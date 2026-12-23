import "server-only"
import { and, eq, sql } from "drizzle-orm"

import { charge, refundQuietly } from "@/lib/credits"
import type { Db } from "@/lib/db"
import { scriptCharacters, scripts } from "@/lib/db/schema"
import * as media from "@/lib/media"
import {
  MAX_CHARACTER_NAME_LENGTH,
  MAX_CHARACTER_TEXT_LENGTH,
  MAX_CHARACTERS,
  MAX_IMAGES_PER_DAY,
  type CastMember,
  type Look,
} from "@/lib/script/rules"
import { saveLook, ScriptError, sheetStatusOf } from "@/lib/scripts"

/* The cast of a story: its characters, props and places, and the design
   sheet drawn for each. Every write of the `script_characters` table is
   here; the look itself (style, palette, format, approval) is on the
   script's row and written in lib/scripts.ts, which also reads the cast
   into the script's view.

   A sheet is drawn in a run of its own (app/api/scripts/[scriptId]/
   characters/[characterId]/draw): `startSheet` marks the member drawing,
   the agent draws, `finishSheet` stores the picture or `failSheet` says
   why there is none. Every move is a compare-and-set on the status it
   leaves, as a script's are. Drawing again keeps the earlier sheets. */

/** A refusal the creator should read, as opposed to a bug. */
export class CastError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CastError"
  }
}

const DAY_MS = 24 * 60 * 60_000

/** The creator's own script, as the cast needs it: its id, its look and whether the look is approved. */
async function ownScript(db: Db, userId: string, scriptId: string) {
  const [row] = await db
    .select({
      id: scripts.id,
      status: scripts.status,
      style: scripts.style,
      palette: scripts.palette,
      format: scripts.format,
      lookApprovedAt: scripts.lookApprovedAt,
    })
    .from(scripts)
    .where(and(eq(scripts.id, scriptId), eq(scripts.userId, userId)))
    .limit(1)
  if (!row) throw new ScriptError("That script is not here any more.")
  return row
}

function tidy(member: CastMember): CastMember {
  const name = member.name.trim()
  if (!name) throw new CastError("Give the character a name.")
  if (name.length > MAX_CHARACTER_NAME_LENGTH) throw new CastError(`Keep the name under ${MAX_CHARACTER_NAME_LENGTH} characters.`)
  const description = member.description.trim()
  if (!description) throw new CastError(`Describe ${name}, so a picture can be drawn.`)
  if (description.length > MAX_CHARACTER_TEXT_LENGTH || member.features.length > MAX_CHARACTER_TEXT_LENGTH) {
    throw new CastError(`Keep each description under ${MAX_CHARACTER_TEXT_LENGTH} characters.`)
  }
  return { name, role: member.role, description, features: member.features.trim() }
}

/** The cast agent's proposal replaces what was there: the look on the script, the members as rows. Only before the look is approved. */
export async function proposeCast(
  db: Db,
  userId: string,
  scriptId: string,
  proposal: { style: string; palette: string; cast: CastMember[] },
  now = new Date(),
) {
  const script = await ownScript(db, userId, scriptId)
  if (script.lookApprovedAt) throw new CastError("The look is approved. The cast can be changed one member at a time now.")
  const members = proposal.cast.slice(0, MAX_CHARACTERS).map(tidy)
  await db.transaction(async (tx) => {
    await saveLook(tx, userId, scriptId, { style: proposal.style, palette: proposal.palette }, now)
    await tx.delete(scriptCharacters).where(eq(scriptCharacters.scriptId, scriptId))
    if (members.length > 0) {
      await tx
        .insert(scriptCharacters)
        .values(members.map((member, sort) => ({ ...member, scriptId, sort, createdAt: now, updatedAt: now })))
    }
  })
}

/** Adds a member at the end of the cast, in the creator's words. */
export async function addCharacter(db: Db, userId: string, scriptId: string, member: CastMember, now = new Date()): Promise<string> {
  await ownScript(db, userId, scriptId)
  const [{ members }] = await db
    .select({ members: sql<number>`count(*)::int` })
    .from(scriptCharacters)
    .where(eq(scriptCharacters.scriptId, scriptId))
  if (members >= MAX_CHARACTERS) throw new CastError(`A story can have up to ${MAX_CHARACTERS} characters, props and places.`)
  const [row] = await db
    .insert(scriptCharacters)
    .values({ ...tidy(member), scriptId, sort: members, createdAt: now, updatedAt: now })
    .returning({ id: scriptCharacters.id })
  return row.id
}

/** Changes a member's words. Its sheet, if any, stays: a description changed after drawing is drawn again by the creator's choice. */
export async function saveCharacter(db: Db, userId: string, scriptId: string, characterId: string, member: CastMember, now = new Date()) {
  await ownScript(db, userId, scriptId)
  const updated = await db
    .update(scriptCharacters)
    .set({ ...tidy(member), updatedAt: now })
    .where(and(eq(scriptCharacters.id, characterId), eq(scriptCharacters.scriptId, scriptId)))
    .returning({ id: scriptCharacters.id })
  if (updated.length === 0) throw new CastError("That character is not here any more.")
}

/** Takes a member out of the cast. Its sheets go with it. */
export async function removeCharacter(db: Db, userId: string, scriptId: string, characterId: string) {
  await ownScript(db, userId, scriptId)
  const [removed] = await db
    .delete(scriptCharacters)
    .where(and(eq(scriptCharacters.id, characterId), eq(scriptCharacters.scriptId, scriptId)))
    .returning({ sheetAssetId: scriptCharacters.sheetAssetId, earlierSheetIds: scriptCharacters.earlierSheetIds })
  if (!removed) return
  await media.discardUnused(db, userId, [...removed.earlierSheetIds, ...(removed.sheetAssetId ? [removed.sheetAssetId] : [])])
}

/** Every sheet of a script's cast, for whoever deletes the script. */
export async function sheetAssetIds(db: Db, scriptId: string): Promise<string[]> {
  const rows = await db
    .select({ sheetAssetId: scriptCharacters.sheetAssetId, earlierSheetIds: scriptCharacters.earlierSheetIds })
    .from(scriptCharacters)
    .where(eq(scriptCharacters.scriptId, scriptId))
  return rows.flatMap((row) => [...row.earlierSheetIds, ...(row.sheetAssetId ? [row.sheetAssetId] : [])])
}

export type SheetJob = { look: Look; subject: CastMember }

/* Begins drawing a member's sheet: the look must be approved, the member
   must not be drawing already, and the creator must be under the day's
   limit of pictures and have the credits for one, which are taken here.
   Returns what the agent needs. */
export async function startSheet(db: Db, userId: string, scriptId: string, characterId: string, now = new Date()): Promise<SheetJob> {
  const script = await ownScript(db, userId, scriptId)
  if (!script.lookApprovedAt || !script.style || !script.palette)
    throw new CastError("Approve the look first: the sheets are drawn in its style.")
  const drawn = await media.countGeneratedSince(db, userId, new Date(now.getTime() - DAY_MS))
  if (drawn >= MAX_IMAGES_PER_DAY)
    throw new CastError(
      `You have drawn ${MAX_IMAGES_PER_DAY} pictures in the last day, which is the most the studio can draw for one creator. Try again tomorrow.`,
    )
  const [row] = await db
    .select()
    .from(scriptCharacters)
    .where(and(eq(scriptCharacters.id, characterId), eq(scriptCharacters.scriptId, scriptId)))
    .limit(1)
  if (!row) throw new CastError("That character is not here any more.")
  if (sheetStatusOf(row, now) === "drawing") throw new CastError(`${row.name} is being drawn. Wait for that sheet.`)

  await db.transaction(async (tx) => {
    const started = await tx
      .update(scriptCharacters)
      .set({ sheetStatus: "drawing", errorMessage: null, updatedAt: now })
      .where(and(eq(scriptCharacters.id, characterId), eq(scriptCharacters.sheetStatus, row.sheetStatus)))
      .returning({ id: scriptCharacters.id })
    if (started.length === 0) throw new CastError(`${row.name} is being drawn. Wait for that sheet.`)
    await charge(tx, userId, [{ what: "sheet", ref: characterId }], now)
  })
  return {
    look: { style: script.style, palette: script.palette, format: script.format as Look["format"] },
    subject: { name: row.name, role: row.role, description: row.description, features: row.features },
  }
}

/** Keeps the picture the agent drew as the member's sheet; the sheet it had before joins the earlier ones. False when the member was not waiting for it. */
export async function finishSheet(
  db: Db,
  userId: string,
  characterId: string,
  picture: media.GeneratedFile,
  now = new Date(),
): Promise<boolean> {
  const [row] = await db.select().from(scriptCharacters).where(eq(scriptCharacters.id, characterId)).limit(1)
  if (!row || row.sheetStatus !== "drawing") return false
  const asset = await media.createGenerated(db, userId, picture)
  const updated = await db
    .update(scriptCharacters)
    .set({
      sheetAssetId: asset.id,
      earlierSheetIds: row.sheetAssetId ? [...row.earlierSheetIds, row.sheetAssetId] : row.earlierSheetIds,
      sheetStatus: "drawn",
      errorMessage: null,
      updatedAt: now,
    })
    .where(and(eq(scriptCharacters.id, characterId), eq(scriptCharacters.sheetStatus, "drawing")))
    .returning({ id: scriptCharacters.id })
  if (updated.length === 0) {
    // The member was deleted, or the drawing was given up on, while the picture was stored.
    await media.discardUnused(db, userId, [asset.id])
    return false
  }
  return true
}

/** Records why there is no sheet. False when the member was not waiting for one. */
export async function failSheet(db: Db, characterId: string, message: string, now = new Date()): Promise<boolean> {
  const updated = await db
    .update(scriptCharacters)
    .set({ sheetStatus: "failed", errorMessage: message, updatedAt: now })
    .where(and(eq(scriptCharacters.id, characterId), eq(scriptCharacters.sheetStatus, "drawing")))
    .returning({ id: scriptCharacters.id })
  if (updated.length > 0) await refundQuietly(db, characterId)
  return updated.length > 0
}
