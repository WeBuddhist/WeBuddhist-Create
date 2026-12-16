import "server-only"
import { and, arrayContains, asc, count, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm"

import type { Db, Executor, Tx } from "@/lib/db"
import { scriptCharacters, scripts, users, type ScriptCharacterRow, type ScriptRow, type ScriptStatus } from "@/lib/db/schema"
import { frameAssetIds, framesOf, type FrameView } from "@/lib/frames"
import { clipAssetIds, clipsOf, type ClipView } from "@/lib/voice"
import * as media from "@/lib/media"
import type { MediaView } from "@/lib/media-rules"
import {
  DRAW_TIMEOUT_MS,
  isDuration,
  isFormat,
  MAX_BODY_LENGTH,
  MAX_PALETTE_LENGTH,
  MAX_PROMPT_LENGTH,
  MAX_RUNS_PER_DAY,
  MAX_STYLE_LENGTH,
  MAX_TITLE_LENGTH,
  RUN_TIMEOUT_MS,
  tidyTags,
  withoutCues,
  withoutMarkers,
  type Brief,
  type CharacterRole,
  type Format,
  type Review,
  type ScriptSource,
  type SheetStatus,
  DEFAULT_VOICE,
  isVoice,
  type Voice,
} from "@/lib/script/rules"

/* A creator's scripts, and the directory of the ones they have shared.
   Every read and write of the `scripts` table is here.

   A script belongs to one creator. Each function takes the signed-in
   user's id and changes only that user's rows. Anyone signed in can read a
   shared script and start their own from it; nobody but its owner can
   change it, and its prompt stays its owner's.

   A script's status follows its stages: `generating` while the story is
   planned, `briefed` once its brief is written, `generating` again while
   the script is written from the brief, then `ready` or `failed`. A
   creator who asks for words with no plan goes generating → ready in one
   run. Every move is a compare-and-set on the status it leaves, so a run
   that finishes after its script was deleted, or twice, changes nothing.
   A revision is a new row that names the script it revised.

   After the script comes the look: the style and palette its pictures
   are drawn in, proposed by the cast agent and edited by the creator, and
   the cast, which has a table of its own (lib/cast.ts writes it; the view
   of it is read here with the script). Approving the look fixes it, and
   is what lets the sheets be drawn. */

/** A refusal the creator should read, as opposed to a bug. */
export class ScriptError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ScriptError"
  }
}

export type ScriptView = {
  id: string
  title: string
  body: string
  language: string | null
  durationSeconds: number
  status: ScriptStatus
  /** Why the run failed. */
  errorMessage: string | null
  /** Every passage the run cited. The body says which are still cited (citedKeys). */
  sources: ScriptSource[]
  /** The story's plan, where it was planned first. */
  brief: Brief | null
  /** What the fresh-eyes reviewer said of the script. */
  review: Review | null
  /** The creator's own script this one revised, and the ones that revised this. Empty for anyone else's. */
  revisedFromId: string | null
  revisedIntoIds: string[]
  /** How the story is to be drawn, and who is in it. */
  look: LookView
  /** The storyboard: every frame drawn, newest first (lib/frames.ts). */
  frames: FrameView[]
  /** The voice-over: every clip recorded, newest first (lib/voice.ts). */
  audio: ClipView[]
  /** The voice the story is read in. */
  voice: Voice
  tags: string[]
  shared: boolean
  authorName: string
  /** Whether it is the asking user's own. */
  mine: boolean
  /** What its owner asked for. Null for anyone else. */
  prompt: string | null
  createdAt: string
  updatedAt: string
}

export type CharacterView = {
  id: string
  name: string
  role: CharacterRole
  description: string
  features: string
  /** The design sheet, once drawn. */
  sheet: MediaView | null
  /** Sheets drawn before the current one, oldest first. */
  earlierSheets: MediaView[]
  sheetStatus: SheetStatus
  /** Why the last drawing failed. */
  errorMessage: string | null
}

export type LookView = {
  /** Null until the cast agent has proposed one. */
  style: string | null
  palette: string | null
  format: Format
  /** When the creator approved the look; null while it is still open. */
  approvedAt: string | null
  /** Whether any sheet has been drawn: the look cannot be reopened once one has. */
  drawn: boolean
  characters: CharacterView[]
}

/** A script as a row of a list. */
export type ScriptCard = {
  id: string
  title: string
  /** How it begins, as plain text. */
  excerpt: string
  tags: string[]
  language: string | null
  durationSeconds: number
  status: ScriptStatus
  shared: boolean
  authorName: string
  /** ISO time: when it was shared, in the directory; when it was made, among one's own. */
  at: string
}

const INTERRUPTED = "The run was interrupted before it finished. Nothing was lost but the wait: try again."
const ANONYMOUS = "A creator"

/** A run that never reported back reads as failed (RUN_TIMEOUT_MS). A run begins by touching `updatedAt`. */
function statusOf(row: Pick<ScriptRow, "status" | "updatedAt">, now: Date): ScriptStatus {
  return row.status === "generating" && now.getTime() - row.updatedAt.getTime() > RUN_TIMEOUT_MS ? "failed" : row.status
}

/** A drawing that never reported back reads as failed (DRAW_TIMEOUT_MS). */
export const sheetStatusOf = (row: Pick<ScriptCharacterRow, "sheetStatus" | "updatedAt">, now: Date): SheetStatus =>
  row.sheetStatus === "drawing" && now.getTime() - row.updatedAt.getTime() > DRAW_TIMEOUT_MS ? "failed" : row.sheetStatus

const plain = (body: string) =>
  withoutMarkers(withoutCues(body))
    .replace(/^#+\s*/gm, "")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim()

/* ---------- a run ---------- */

export type RunInput = { prompt: string; durationSeconds: number }

/** Refuses a second run while one of the creator's is going. */
async function assertNotRunning(tx: Tx, userId: string, now: Date) {
  const [running] = await tx
    .select({ id: scripts.id })
    .from(scripts)
    .where(
      and(eq(scripts.userId, userId), eq(scripts.status, "generating"), gt(scripts.updatedAt, new Date(now.getTime() - RUN_TIMEOUT_MS))),
    )
    .limit(1)
  if (running) throw new ScriptError("A script of yours is still being written. Wait for it to finish, then start the next.")
}

/** Refuses the day's run after the limit. A script deleted since still took its run, but its row is gone, so it is not counted. */
async function assertUnderDayLimit(tx: Tx, userId: string, now: Date) {
  const [{ runs }] = await tx
    .select({ runs: count() })
    .from(scripts)
    .where(and(eq(scripts.userId, userId), isNull(scripts.copiedFromId), gt(scripts.createdAt, new Date(now.getTime() - 24 * 60 * 60_000))))
  if (runs >= MAX_RUNS_PER_DAY) {
    throw new ScriptError(`You have reached ${MAX_RUNS_PER_DAY} scripts in 24 hours. Try again tomorrow.`)
  }
}

/** Opens a run: the script's row, `generating`. One at a time for a
    creator, and no more than MAX_RUNS_PER_DAY in any 24 hours. The row
    serves the story's first stage, its brief, and then its script. */
export async function startScript(db: Db, userId: string, input: RunInput, now = new Date()): Promise<string> {
  const prompt = input.prompt.trim()
  if (!prompt) throw new ScriptError("Say what the script should be about.")
  if (prompt.length > MAX_PROMPT_LENGTH) {
    throw new ScriptError(`Keep the request under ${MAX_PROMPT_LENGTH.toLocaleString("en")} characters.`)
  }
  if (!isDuration(input.durationSeconds)) throw new ScriptError("Choose one of the lengths on the slider.")

  return db.transaction(async (tx) => {
    // Two requests from the same creator take turns here, so both cannot slip under the limits.
    await tx.execute(sql`select 1 from ${users} where ${users.id} = ${userId} for update`)
    await assertNotRunning(tx, userId, now)
    await assertUnderDayLimit(tx, userId, now)

    const [row] = await tx
      .insert(scripts)
      .values({ userId, prompt, durationSeconds: input.durationSeconds, createdAt: now, updatedAt: now })
      .returning({ id: scripts.id })
    return row.id
  })
}

export type BriefResult = {
  brief: Brief
  /** The passages the story was planned on, kept for the writer. */
  passages: ScriptSource[]
  model: string
  usage: Record<string, number>
}

/** Closes the planning stage with its brief: the row is `briefed`, waiting for the creator. False when it was no longer waiting for one. */
export async function finishBrief(db: Db, id: string, result: BriefResult, now = new Date()): Promise<boolean> {
  const updated = await db
    .update(scripts)
    .set({
      brief: result.brief,
      sources: result.passages,
      model: result.model,
      usage: result.usage,
      status: "briefed",
      errorMessage: null,
      updatedAt: now,
    })
    .where(and(eq(scripts.id, id), eq(scripts.status, "generating")))
    .returning({ id: scripts.id })
  return updated.length > 0
}

/** What the writer is given when a script is started from a brief, or a revision from a script. */
export type Writing = {
  id: string
  prompt: string
  durationSeconds: number
  brief: Brief | null
  passages: ScriptSource[]
  revision: { body: string; review: Review | null; notes: string } | null
}

/** Opens the writing stage of the creator's own planned script, with the
    brief as they last edited it: a `briefed` row, or a `failed` one whose
    writing did not finish, which is tried again. The row's run was counted
    when the story was planned; this stage is not another. */
export async function startFromBrief(db: Db, userId: string, id: string, brief: Brief, now = new Date()): Promise<Writing> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select 1 from ${users} where ${users.id} = ${userId} for update`)
    await assertNotRunning(tx, userId, now)
    const [row] = await tx
      .update(scripts)
      .set({ brief, status: "generating", errorMessage: null, updatedAt: now })
      .where(and(eq(scripts.id, id), eq(scripts.userId, userId), inArray(scripts.status, ["briefed", "failed"]), isNotNull(scripts.brief)))
      .returning({ prompt: scripts.prompt, durationSeconds: scripts.durationSeconds, passages: scripts.sources })
    if (!row) throw new ScriptError("That story is not waiting to be written: it is not here any more, or its script was started already.")
    return { id, ...row, brief, revision: null }
  })
}

/** Opens a revision of the creator's own finished script: a new row and a
    new run, with the same request, length and brief, that names the script
    it revises. `notes` is what the creator asks for, beside the review. */
export async function reviseScript(db: Db, userId: string, id: string, notes: string, now = new Date()): Promise<Writing> {
  const asked = notes.trim()
  if (asked.length > MAX_PROMPT_LENGTH) {
    throw new ScriptError(`Keep the notes under ${MAX_PROMPT_LENGTH.toLocaleString("en")} characters.`)
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`select 1 from ${users} where ${users.id} = ${userId} for update`)
    const [source] = await tx
      .select()
      .from(scripts)
      .where(and(eq(scripts.id, id), eq(scripts.userId, userId), eq(scripts.status, "ready")))
      .limit(1)
    if (!source) throw new ScriptError("Only a finished script of yours can be revised.")
    await assertNotRunning(tx, userId, now)
    await assertUnderDayLimit(tx, userId, now)

    const [row] = await tx
      .insert(scripts)
      .values({
        userId,
        prompt: source.prompt,
        durationSeconds: source.durationSeconds,
        brief: source.brief,
        revisedFromId: source.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: scripts.id })
    return {
      id: row.id,
      prompt: source.prompt,
      durationSeconds: source.durationSeconds,
      brief: source.brief,
      passages: [],
      revision: { body: source.body, review: source.review, notes: asked },
    }
  })
}

export type RunResult = {
  title: string
  body: string
  language: string | null
  sources: ScriptSource[]
  tags: string[]
  /** What the fresh-eyes reviewer said. Null as written: a script is reviewed only when the creator asks (startReview). */
  review: Review | null
  model: string
  usage: Record<string, number>
}

/** Closes a run with what it wrote. False when the script is no longer waiting for one. */
export async function finishScript(db: Db, id: string, result: RunResult, now = new Date()): Promise<boolean> {
  const updated = await db
    .update(scripts)
    .set({
      title: result.title.trim().slice(0, MAX_TITLE_LENGTH) || "Untitled script",
      body: result.body.slice(0, MAX_BODY_LENGTH),
      language: result.language,
      sources: result.sources,
      tags: tidyTags(result.tags),
      review: result.review,
      model: result.model,
      usage: result.usage,
      status: "ready",
      errorMessage: null,
      updatedAt: now,
    })
    .where(and(eq(scripts.id, id), eq(scripts.status, "generating")))
    .returning({ id: scripts.id })
  return updated.length > 0
}

/* ---------- the review ---------- */

/** What the reviewer is given: the creator's own finished script, as its words are now. */
export async function startReview(db: Db, userId: string, id: string): Promise<{ id: string; title: string; body: string }> {
  const [row] = await db
    .select({ title: scripts.title, body: scripts.body })
    .from(scripts)
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId), eq(scripts.status, "ready")))
    .limit(1)
  if (!row) throw new ScriptError("Only a finished script of yours can be reviewed.")
  return { id, ...row }
}

/** Keeps what the reviewer said, in place of any earlier review. False when the script is gone or not finished. */
export async function finishReview(db: Db, id: string, review: Review, now = new Date()): Promise<boolean> {
  const updated = await db
    .update(scripts)
    .set({ review, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.status, "ready")))
    .returning({ id: scripts.id })
  return updated.length > 0
}

/** Closes a run that did not produce a script, with the reason for the creator. */
export async function failScript(db: Db, id: string, message: string, now = new Date()): Promise<boolean> {
  const updated = await db
    .update(scripts)
    .set({ status: "failed", errorMessage: message, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.status, "generating")))
    .returning({ id: scripts.id })
  return updated.length > 0
}

/* ---------- reading ---------- */

/** One script: the user's own, or one that is shared. Someone else's private script and no script look the same. */
export async function getScript(db: Db, userId: string, id: string, now = new Date()): Promise<ScriptView | null> {
  const [found] = await db
    .select({ row: scripts, authorName: users.name })
    .from(scripts)
    .innerJoin(users, eq(users.id, scripts.userId))
    .where(and(eq(scripts.id, id), or(eq(scripts.userId, userId), eq(scripts.visibility, "public"))))
    .limit(1)
  if (!found) return null
  const { row } = found
  const mine = row.userId === userId
  const status = statusOf(row, now)
  const revisions = mine
    ? await db
        .select({ id: scripts.id })
        .from(scripts)
        .where(and(eq(scripts.revisedFromId, id), eq(scripts.userId, userId), inArray(scripts.status, ["generating", "ready"])))
        .orderBy(scripts.createdAt)
    : []
  const look = await lookOf(db, row, now)
  const frames = await framesOf(db, row, now)
  const audio = await clipsOf(db, row, now)
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    language: row.language,
    durationSeconds: row.durationSeconds,
    status,
    errorMessage: status === "failed" && mine ? (row.errorMessage ?? INTERRUPTED) : null,
    sources: row.sources,
    brief: row.brief,
    review: mine ? row.review : null,
    revisedFromId: mine ? row.revisedFromId : null,
    revisedIntoIds: revisions.map((revision) => revision.id),
    look,
    frames,
    audio,
    voice: row.voice && isVoice(row.voice) ? row.voice : DEFAULT_VOICE,
    tags: row.tags,
    shared: row.visibility === "public",
    authorName: found.authorName?.trim() || ANONYMOUS,
    mine,
    prompt: mine ? row.prompt : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** The look and the cast of a script, with a link to each sheet. The sheets are the owner's files. */
async function lookOf(db: Db, row: ScriptRow, now: Date): Promise<LookView> {
  const members = await db
    .select()
    .from(scriptCharacters)
    .where(eq(scriptCharacters.scriptId, row.id))
    .orderBy(asc(scriptCharacters.sort), asc(scriptCharacters.createdAt))
  const ids = members.flatMap((member) => [...member.earlierSheetIds, ...(member.sheetAssetId ? [member.sheetAssetId] : [])])
  const views = new Map((await media.viewAssets(db, row.userId, ids)).map((view) => [view.id, view]))
  const characters = members.map((member) => {
    const status = sheetStatusOf(member, now)
    return {
      id: member.id,
      name: member.name,
      role: member.role,
      description: member.description,
      features: member.features,
      sheet: (member.sheetAssetId && views.get(member.sheetAssetId)) || null,
      earlierSheets: member.earlierSheetIds.flatMap((sheetId) => views.get(sheetId) ?? []),
      sheetStatus: status,
      errorMessage: status === "failed" ? (member.errorMessage ?? "The drawing was interrupted before it finished. Try again.") : null,
    }
  })
  return {
    style: row.style,
    palette: row.palette,
    format: isFormat(row.format) ? row.format : "16:9",
    approvedAt: row.lookApprovedAt?.toISOString() ?? null,
    drawn: members.some((member) => member.sheetAssetId !== null),
    characters,
  }
}

const card = {
  id: scripts.id,
  title: scripts.title,
  // Enough of the start to make an excerpt from, without carrying every script whole. A story not yet written begins with its meaning.
  start: sql<string>`case when ${scripts.body} = '' then coalesce(${scripts.brief}->>'meaning', '') else left(${scripts.body}, 600) end`,
  tags: scripts.tags,
  language: scripts.language,
  durationSeconds: scripts.durationSeconds,
  status: scripts.status,
  visibility: scripts.visibility,
  createdAt: scripts.createdAt,
  updatedAt: scripts.updatedAt,
  sharedAt: scripts.sharedAt,
  prompt: scripts.prompt,
  authorName: users.name,
}

type CardRow = {
  id: string
  title: string
  start: string
  tags: string[]
  language: string | null
  durationSeconds: number
  status: ScriptStatus
  visibility: ScriptRow["visibility"]
  createdAt: Date
  updatedAt: Date
  sharedAt: Date | null
  prompt: string
  authorName: string | null
}

const EXCERPT_LENGTH = 220

function toCard(row: CardRow, now: Date, own: boolean): ScriptCard {
  const text = plain(row.start)
  return {
    id: row.id,
    // One's own unfinished script has no title yet: it goes by what was asked for.
    title: row.title || (own ? row.prompt : "Untitled script"),
    excerpt: text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…` : text,
    tags: row.tags,
    language: row.language,
    durationSeconds: row.durationSeconds,
    status: statusOf(row, now),
    shared: row.visibility === "public",
    authorName: row.authorName?.trim() || ANONYMOUS,
    at: (own ? row.createdAt : (row.sharedAt ?? row.createdAt)).toISOString(),
  }
}

/** The user's own scripts, the newest first. */
export async function listScripts(db: Db, userId: string, limit = 100, now = new Date()): Promise<ScriptCard[]> {
  const rows = await db
    .select(card)
    .from(scripts)
    .innerJoin(users, eq(users.id, scripts.userId))
    .where(eq(scripts.userId, userId))
    .orderBy(desc(scripts.createdAt))
    .limit(limit)
  return rows.map((row) => toCard(row, now, true))
}

/* ---------- the directory ---------- */

/** Shared scripts, the latest shared first; with `tag`, only those that carry it. */
export async function listDirectory(db: Db, options: { tag?: string; limit?: number } = {}, now = new Date()): Promise<ScriptCard[]> {
  const [tag] = options.tag ? tidyTags([options.tag]) : []
  if (options.tag && !tag) return []
  const rows = await db
    .select(card)
    .from(scripts)
    .innerJoin(users, eq(users.id, scripts.userId))
    .where(and(eq(scripts.visibility, "public"), tag ? arrayContains(scripts.tags, [tag]) : undefined))
    .orderBy(desc(scripts.sharedAt))
    .limit(options.limit ?? 60)
  return rows.map((row) => toCard(row, now, false))
}

/** The tags shared scripts carry, the most used first. */
export async function listDirectoryTags(db: Db, limit = 40): Promise<{ tag: string; count: number }[]> {
  const tag = sql<string>`tag`
  return db
    .select({ tag, count: count() })
    .from(sql`${scripts}, unnest(${scripts.tags}) as tag`)
    .where(eq(scripts.visibility, "public"))
    .groupBy(tag)
    .orderBy(desc(count()), tag)
    .limit(limit)
}

/* ---------- changing one's own ---------- */

async function own(db: Db, userId: string, id: string): Promise<ScriptRow> {
  const [row] = await db
    .select()
    .from(scripts)
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId)))
    .limit(1)
  if (!row) throw new ScriptError("That script is not here any more.")
  return row
}

/** Saves the creator's own edits to a finished script. */
export async function saveScript(db: Db, userId: string, id: string, input: { title: string; body: string }, now = new Date()) {
  const title = input.title.trim()
  if (!title) throw new ScriptError("Give the script a title.")
  if (title.length > MAX_TITLE_LENGTH) throw new ScriptError(`Keep the title under ${MAX_TITLE_LENGTH} characters.`)
  if (!input.body.trim()) throw new ScriptError("The script is empty. Delete it if you no longer want it.")
  if (input.body.length > MAX_BODY_LENGTH) throw new ScriptError("The script is too long to save.")

  const updated = await db
    .update(scripts)
    .set({ title, body: input.body, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId), eq(scripts.status, "ready")))
    .returning({ id: scripts.id })
  if (updated.length === 0) throw new ScriptError("That script cannot be edited: it is not here any more, or it was never finished.")
}

/** Deletes the creator's own script, and the pictures drawn for it. Scripts others started from it stay. */
export async function deleteScript(db: Db, userId: string, id: string) {
  const [own] = await db
    .select({ id: scripts.id })
    .from(scripts)
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId)))
    .limit(1)
  if (!own) return
  const sheets = await db
    .select({ sheetAssetId: scriptCharacters.sheetAssetId, earlierSheetIds: scriptCharacters.earlierSheetIds })
    .from(scriptCharacters)
    .where(eq(scriptCharacters.scriptId, id))
  const frames = await frameAssetIds(db, id)
  const clips = await clipAssetIds(db, id)
  await db.delete(scripts).where(and(eq(scripts.id, id), eq(scripts.userId, userId)))
  await media.discardUnused(db, userId, [
    ...sheets.flatMap((row) => [...row.earlierSheetIds, ...(row.sheetAssetId ? [row.sheetAssetId] : [])]),
    ...frames,
    ...clips,
  ])
}

/* ---------- the voice ---------- */

/** Chooses the voice the story's scenes are read in from now on. Clips already recorded keep theirs. */
export async function chooseVoice(db: Db, userId: string, id: string, voice: string, now = new Date()) {
  await own(db, userId, id)
  if (!isVoice(voice)) throw new ScriptError("That is not one of the voices.")
  await db
    .update(scripts)
    .set({ voice, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId)))
}

/* ---------- the look ---------- */

export type LookInput = { style: string; palette: string; format?: Format }

/** Saves the look as the creator (or the cast agent) has it. Only while the look is open. */
export async function saveLook(db: Executor, userId: string, id: string, input: LookInput, now = new Date()) {
  const style = input.style.trim()
  const palette = input.palette.trim()
  if (!style) throw new ScriptError("Say how the pictures are to look.")
  if (style.length > MAX_STYLE_LENGTH || palette.length > MAX_PALETTE_LENGTH)
    throw new ScriptError("Keep the style and the palette shorter.")
  const updated = await db
    .update(scripts)
    .set({ style, palette, ...(input.format ? { format: input.format } : {}), updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId), eq(scripts.status, "ready"), isNull(scripts.lookApprovedAt)))
    .returning({ id: scripts.id })
  if (updated.length === 0)
    throw new ScriptError("The look cannot be changed: the script is not finished, or the look is approved already.")
}

/** Fixes the look. The sheets can be drawn from now on, and the style no longer changes. */
export async function approveLook(db: Db, userId: string, id: string, now = new Date()) {
  const updated = await db
    .update(scripts)
    .set({ lookApprovedAt: now, updatedAt: now })
    .where(
      and(
        eq(scripts.id, id),
        eq(scripts.userId, userId),
        eq(scripts.status, "ready"),
        isNotNull(scripts.style),
        isNull(scripts.lookApprovedAt),
      ),
    )
    .returning({ id: scripts.id })
  if (updated.length === 0) throw new ScriptError("The look cannot be approved: there is none yet, or it is approved already.")
}

/** Opens the look again, while nothing has been drawn in it. */
export async function reopenLook(db: Db, userId: string, id: string, now = new Date()) {
  const [drawn] = await db
    .select({ id: scriptCharacters.id })
    .from(scriptCharacters)
    .where(and(eq(scriptCharacters.scriptId, id), isNotNull(scriptCharacters.sheetAssetId)))
    .limit(1)
  if (drawn) throw new ScriptError("A sheet has been drawn in this look, so the look stays. Start a new story to try another.")
  await db
    .update(scripts)
    .set({ lookApprovedAt: null, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId)))
}

/** Puts a finished script in the directory under `tags`, or changes the tags of one already there. */
export async function shareScript(db: Db, userId: string, id: string, tags: string[], now = new Date()) {
  const row = await own(db, userId, id)
  if (statusOf(row, now) !== "ready") throw new ScriptError("Only a finished script can be shared.")
  const tidy = tidyTags(tags)
  if (tidy.length === 0) throw new ScriptError("Add at least one tag, so the script can be found.")

  await db
    .update(scripts)
    // The time of the first sharing stands: changing tags does not move a script to the top.
    .set({ visibility: "public", sharedAt: row.sharedAt ?? now, tags: tidy, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId), eq(scripts.status, "ready")))
}

/** Takes a script out of the directory. It keeps its tags, for the next time. */
export async function unshareScript(db: Db, userId: string, id: string, now = new Date()) {
  await db
    .update(scripts)
    .set({ visibility: "private", sharedAt: null, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId)))
}

/** A private copy of a shared script (or of one's own) to work on. The
    text, its sources and its tags come along; the request that made it
    does not, when it was someone else's. */
export async function copyScript(db: Db, userId: string, id: string, now = new Date()): Promise<string> {
  const [source] = await db
    .select()
    .from(scripts)
    .where(and(eq(scripts.id, id), eq(scripts.status, "ready"), or(eq(scripts.userId, userId), eq(scripts.visibility, "public"))))
    .limit(1)
  if (!source) throw new ScriptError("That script is no longer shared.")

  const [row] = await db
    .insert(scripts)
    .values({
      userId,
      title: source.title,
      prompt: source.userId === userId ? source.prompt : "",
      body: source.body,
      language: source.language,
      durationSeconds: source.durationSeconds,
      status: "ready",
      sources: source.sources,
      brief: source.brief,
      tags: source.tags,
      copiedFromId: source.id,
      model: source.model,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: scripts.id })
  return row.id
}
