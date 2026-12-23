import "server-only"
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm"

import { charge, refundQuietly } from "@/lib/credits"
import type { Db } from "@/lib/db"
import { scriptCharacters, scriptFrames, scripts, type ScriptFrameRow } from "@/lib/db/schema"
import * as media from "@/lib/media"
import type { MediaView } from "@/lib/media-rules"
import * as storage from "@/lib/storage"
import {
  castIn,
  DRAW_TIMEOUT_MS,
  isFormat,
  MAX_IMAGES_PER_DAY,
  MAX_REFERENCE_SHEETS,
  scenes,
  type CastMember,
  type FrameStatus,
  type Look,
  type Scene,
} from "@/lib/script/rules"

/* The storyboard of a story: one frame per scene, drawn from the scene's
   visual direction with the sheets of the cast in it beside the prompt.
   Every write of the `script_frames` table is here. The frames are read
   into the script's view by lib/scripts.ts.

   A frame is drawn in a run of its own (app/api/scripts/[scriptId]/
   frames): `startFrames` opens a row per scene asked for, `drawing`; the
   route writes the prompts and draws the pictures a few at a time, and
   `keepFramesWaiting` speaks for those whose turn has not come;
   `finishFrame` stores the picture or `failFrame` says why there is none. Every frame
   is kept: drawing a scene again adds a frame, and the newest drawn is
   shown. Each move is a compare-and-set on `drawing`, as a sheet's are. */

/** A refusal the creator should read, as opposed to a bug. */
export class FrameError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "FrameError"
  }
}

const DAY_MS = 24 * 60 * 60_000

/** A drawing that never reported back reads as failed (DRAW_TIMEOUT_MS). */
export const frameStatusOf = (row: Pick<ScriptFrameRow, "status" | "updatedAt">, now: Date): FrameStatus =>
  row.status === "drawing" && now.getTime() - row.updatedAt.getTime() > DRAW_TIMEOUT_MS ? "failed" : row.status

export type FrameJob = {
  frameId: string
  scene: Scene
  look: Look
  /** The cast in the scene, each with its sheet's key in the bucket where it has one. */
  cast: (CastMember & { sheetKey: string | null })[]
}

/* Opens a frame for each of `sceneIndexes` (every scene, when none are
   given) and returns what the drawing needs. The look must be approved;
   a scene already being drawn is skipped; the creator must have the
   day's pictures left for them all. */
export async function startFrames(
  db: Db,
  userId: string,
  scriptId: string,
  sceneIndexes: number[] | null,
  now = new Date(),
): Promise<FrameJob[]> {
  const [script] = await db
    .select({
      body: scripts.body,
      status: scripts.status,
      style: scripts.style,
      palette: scripts.palette,
      format: scripts.format,
      lookApprovedAt: scripts.lookApprovedAt,
    })
    .from(scripts)
    .where(and(eq(scripts.id, scriptId), eq(scripts.userId, userId)))
    .limit(1)
  if (!script) throw new FrameError("That script is not here any more.")
  if (!script.lookApprovedAt || !script.style || !script.palette)
    throw new FrameError("Approve the look first: the frames are drawn in its style, with the cast's sheets.")
  const look: Look = { style: script.style, palette: script.palette, format: isFormat(script.format) ? script.format : "16:9" }

  const all = scenes(script.body)
  const wanted = sceneIndexes === null ? all : all.filter((scene) => sceneIndexes.includes(scene.index))
  if (sceneIndexes !== null && wanted.length !== sceneIndexes.length)
    throw new FrameError("That scene is not in the script any more. Reload the page.")
  if (wanted.length === 0) throw new FrameError("The script has no scenes to draw.")

  const busy = await db
    .select({ sceneIndex: scriptFrames.sceneIndex, status: scriptFrames.status, updatedAt: scriptFrames.updatedAt })
    .from(scriptFrames)
    .where(and(eq(scriptFrames.scriptId, scriptId), eq(scriptFrames.status, "drawing")))
  const drawingNow = new Set(busy.filter((row) => frameStatusOf(row, now) === "drawing").map((row) => row.sceneIndex))
  const toDraw = wanted.filter((scene) => !drawingNow.has(scene.index))
  if (toDraw.length === 0)
    throw new FrameError(wanted.length === 1 ? "That scene is being drawn. Wait for its frame." : "Those scenes are being drawn already.")

  // The day's pictures: those drawn, and those being drawn now for any of the creator's scripts.
  const drawn = await media.countGeneratedSince(db, userId, new Date(now.getTime() - DAY_MS))
  const [pending] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(scriptFrames)
    .innerJoin(scripts, eq(scripts.id, scriptFrames.scriptId))
    .where(
      and(
        eq(scripts.userId, userId),
        eq(scriptFrames.status, "drawing"),
        gt(scriptFrames.updatedAt, new Date(now.getTime() - DRAW_TIMEOUT_MS)),
      ),
    )
  const left = MAX_IMAGES_PER_DAY - drawn - (pending?.count ?? 0)
  if (left < toDraw.length) {
    throw new FrameError(
      left <= 0
        ? `You have drawn, or are drawing, ${MAX_IMAGES_PER_DAY} pictures in the last day, which is the most the studio can draw for one creator. Try again tomorrow.`
        : `${toDraw.length} scenes would take you past the ${MAX_IMAGES_PER_DAY} pictures the studio draws for one creator in a day: ${left} ${left === 1 ? "is" : "are"} left. Draw fewer scenes now, or try again tomorrow.`,
    )
  }

  const members = await db.select().from(scriptCharacters).where(eq(scriptCharacters.scriptId, scriptId)).orderBy(scriptCharacters.sort)
  const sheets = new Map(
    (
      await media.readyAssets(
        db,
        userId,
        members.flatMap((member) => member.sheetAssetId ?? []),
      )
    ).map((asset) => [asset.id, asset.storageKey]),
  )
  // Every frame takes its credits as its row is opened, or none is opened: a creator who cannot pay for them all is told so.
  const rows = await db.transaction(async (tx) => {
    const opened = await tx
      .insert(scriptFrames)
      .values(toDraw.map((scene) => ({ scriptId, sceneIndex: scene.index, cue: scene.visual ?? "", createdAt: now, updatedAt: now })))
      .returning({ id: scriptFrames.id, sceneIndex: scriptFrames.sceneIndex })
    await charge(
      tx,
      userId,
      opened.map((row) => ({ what: "frame" as const, ref: row.id })),
      now,
    )
    return opened
  })
  return toDraw.map((scene) => ({
    frameId: rows.find((row) => row.sceneIndex === scene.index)!.id,
    scene,
    look,
    cast: castIn(scene, members)
      .slice(0, MAX_REFERENCE_SHEETS)
      .map((member) => ({
        name: member.name,
        role: member.role,
        description: member.description,
        features: member.features,
        sheetKey: (member.sheetAssetId && sheets.get(member.sheetAssetId)) || null,
      })),
  }))
}

/** The bytes of the sheets a job draws with, read from the bucket. A sheet that cannot be read is left out. */
export async function referenceSheets(job: Pick<FrameJob, "cast">): Promise<{ name: string; bytes: Uint8Array }[]> {
  const read = await Promise.all(
    job.cast.map(async (member) => {
      if (!member.sheetKey) return null
      try {
        return { name: member.name, bytes: await storage.read(member.sheetKey) }
      } catch (error) {
        console.error(`frames: could not read the sheet of ${member.name}`, error)
        return null
      }
    }),
  )
  return read.filter((sheet): sheet is { name: string; bytes: Uint8Array } => sheet !== null)
}

/** Says that these frames are waiting their turn, not lost: the time a drawing is given starts again. */
export async function keepFramesWaiting(db: Db, frameIds: string[], now = new Date()) {
  await db
    .update(scriptFrames)
    .set({ updatedAt: now })
    .where(and(inArray(scriptFrames.id, frameIds), eq(scriptFrames.status, "drawing")))
}

/** Records the prompt the frame is drawn from, while it is drawn. */
export async function notePrompt(db: Db, frameId: string, prompt: string, now = new Date()) {
  await db
    .update(scriptFrames)
    .set({ prompt, updatedAt: now })
    .where(and(eq(scriptFrames.id, frameId), eq(scriptFrames.status, "drawing")))
}

/** Keeps the picture as the frame. False when the frame was not waiting for it. */
export async function finishFrame(
  db: Db,
  userId: string,
  frameId: string,
  picture: media.GeneratedFile,
  prompt: string,
  now = new Date(),
): Promise<boolean> {
  const [row] = await db.select().from(scriptFrames).where(eq(scriptFrames.id, frameId)).limit(1)
  if (!row || row.status !== "drawing") return false
  const asset = await media.createGenerated(db, userId, picture)
  const updated = await db
    .update(scriptFrames)
    .set({ assetId: asset.id, prompt, status: "drawn", errorMessage: null, updatedAt: now })
    .where(and(eq(scriptFrames.id, frameId), eq(scriptFrames.status, "drawing")))
    .returning({ id: scriptFrames.id })
  if (updated.length === 0) {
    await media.discardUnused(db, userId, [asset.id])
    return false
  }
  return true
}

/** Records why there is no picture. False when the frame was not waiting for one. */
export async function failFrame(db: Db, frameId: string, message: string, now = new Date()): Promise<boolean> {
  const updated = await db
    .update(scriptFrames)
    .set({ status: "failed", errorMessage: message, updatedAt: now })
    .where(and(eq(scriptFrames.id, frameId), eq(scriptFrames.status, "drawing")))
    .returning({ id: scriptFrames.id })
  if (updated.length > 0) await refundQuietly(db, frameId)
  return updated.length > 0
}

/** Takes a frame out of the storyboard, picture and all. A frame being drawn stays. */
export async function removeFrame(db: Db, userId: string, scriptId: string, frameId: string) {
  const [own] = await db
    .select({ id: scripts.id })
    .from(scripts)
    .where(and(eq(scripts.id, scriptId), eq(scripts.userId, userId)))
    .limit(1)
  if (!own) throw new FrameError("That script is not here any more.")
  const [removed] = await db
    .delete(scriptFrames)
    .where(and(eq(scriptFrames.id, frameId), eq(scriptFrames.scriptId, scriptId), inArray(scriptFrames.status, ["drawn", "failed"])))
    .returning({ assetId: scriptFrames.assetId })
  if (removed?.assetId) await media.discardUnused(db, userId, [removed.assetId])
}

export type FrameView = {
  id: string
  sceneIndex: number
  /** The visual direction it was drawn for. */
  cue: string
  prompt: string | null
  status: FrameStatus
  errorMessage: string | null
  picture: MediaView | null
  /** True when the scene's direction has changed since, or the scene is gone. */
  stale: boolean
  createdAt: string
}

/** Every frame of a script, newest first (and scene by scene within one drawing), with a link to each picture. The pictures are the owner's files. */
export async function framesOf(db: Db, script: { id: string; userId: string; body: string }, now: Date): Promise<FrameView[]> {
  const rows = await db
    .select()
    .from(scriptFrames)
    .where(eq(scriptFrames.scriptId, script.id))
    .orderBy(desc(scriptFrames.createdAt), asc(scriptFrames.sceneIndex))
  if (rows.length === 0) return []
  const views = new Map(
    (
      await media.viewAssets(
        db,
        script.userId,
        rows.flatMap((row) => row.assetId ?? []),
      )
    ).map((view) => [view.id, view]),
  )
  const current = scenes(script.body)
  return rows.map((row) => {
    const status = frameStatusOf(row, now)
    const scene = current[row.sceneIndex - 1]
    return {
      id: row.id,
      sceneIndex: row.sceneIndex,
      cue: row.cue,
      prompt: row.prompt,
      status,
      errorMessage: status === "failed" ? (row.errorMessage ?? "The drawing was interrupted before it finished. Try again.") : null,
      picture: (row.assetId && views.get(row.assetId)) || null,
      stale: !scene || (scene.visual ?? "") !== row.cue,
      createdAt: row.createdAt.toISOString(),
    }
  })
}

/** The pictures of a script's frames, for whoever deletes the script. */
export async function frameAssetIds(db: Db, scriptId: string): Promise<string[]> {
  const rows = await db.select({ assetId: scriptFrames.assetId }).from(scriptFrames).where(eq(scriptFrames.scriptId, scriptId))
  return rows.flatMap((row) => row.assetId ?? [])
}

/** Whether any frame of the script is being drawn: the page keeps asking while one is. */
export const anyDrawing = (frames: FrameView[]) => frames.some((frame) => frame.status === "drawing")
