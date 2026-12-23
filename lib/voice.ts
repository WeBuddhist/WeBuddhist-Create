import "server-only"
import { and, asc, desc, eq, gt, inArray, or, sql } from "drizzle-orm"

import { charge, refundQuietly } from "@/lib/credits"
import type { Db } from "@/lib/db"
import { mediaAssets, scriptAudio, scripts, type ScriptAudioRow } from "@/lib/db/schema"
import * as media from "@/lib/media"
import type { MediaView } from "@/lib/media-rules"
import { audioLevels } from "@/lib/media-sniff"
import {
  DEFAULT_VOICE,
  DRAW_TIMEOUT_MS,
  isVoice,
  MAX_CLIPS_PER_DAY,
  MAX_NARRATION_LENGTH,
  plainText,
  scenes,
  type ClipStatus,
  type Scene,
  type Voice,
} from "@/lib/script/rules"
import * as storage from "@/lib/storage"

/* The voice-over of a story: one clip per scene, the scene's words read
   aloud in the chosen voice. Every write of the `script_audio` table is
   here. The clips are read into the script's view by lib/scripts.ts.

   A clip is recorded in a run of its own (app/api/scripts/[scriptId]/
   voice): `startClips` opens a row per scene asked for, `recording`; the
   route reads the scenes a few at a time, and `keepClipsWaiting` speaks
   for those whose turn has not come; `finishClip` stores the sound or
   `failClip` says why there is none. Every clip is kept: recording a
   scene again adds a clip, and the newest recorded is heard. Each move
   is a compare-and-set on `recording`, as a frame's is on `drawing`. */

/** A refusal the creator should read, as opposed to a bug. */
export class VoiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "VoiceError"
  }
}

const DAY_MS = 24 * 60 * 60_000

/** A recording that never reported back reads as failed (DRAW_TIMEOUT_MS, the same as a drawing). */
export const clipStatusOf = (row: Pick<ScriptAudioRow, "status" | "updatedAt">, now: Date): ClipStatus =>
  row.status === "recording" && now.getTime() - row.updatedAt.getTime() > DRAW_TIMEOUT_MS ? "failed" : row.status

/** The words of a scene as they are read: plain, on one line. */
export const narrationOf = (scene: Pick<Scene, "narration">) => plainText(scene.narration).replace(/\s+/g, " ").trim()

export type ClipJob = {
  clipId: string
  sceneIndex: number
  text: string
  language: string | null
  voice: Voice
}

/* Opens a clip for each of `sceneIndexes` (every scene, when none are
   given) and returns what the reading needs. A scene already being
   recorded is skipped; the creator must have the day's clips left for
   them all. */
export async function startClips(
  db: Db,
  userId: string,
  scriptId: string,
  sceneIndexes: number[] | null,
  now = new Date(),
): Promise<ClipJob[]> {
  const [script] = await db
    .select({ body: scripts.body, language: scripts.language, voice: scripts.voice })
    .from(scripts)
    .where(and(eq(scripts.id, scriptId), eq(scripts.userId, userId)))
    .limit(1)
  if (!script) throw new VoiceError("That script is not here any more.")
  const voice: Voice = script.voice && isVoice(script.voice) ? script.voice : DEFAULT_VOICE

  const all = scenes(script.body)
  const wanted = sceneIndexes === null ? all : all.filter((scene) => sceneIndexes.includes(scene.index))
  if (sceneIndexes !== null && wanted.length !== sceneIndexes.length)
    throw new VoiceError("That scene is not in the script any more. Reload the page.")
  if (wanted.length === 0) throw new VoiceError("The script has no scenes to read.")
  const long = wanted.find((scene) => narrationOf(scene).length > MAX_NARRATION_LENGTH)
  if (long) throw new VoiceError(`Scene ${long.index} is too long to read in one recording. Split its paragraph in two.`)

  const busy = await db
    .select({ sceneIndex: scriptAudio.sceneIndex, status: scriptAudio.status, updatedAt: scriptAudio.updatedAt })
    .from(scriptAudio)
    .where(and(eq(scriptAudio.scriptId, scriptId), eq(scriptAudio.status, "recording")))
  const recordingNow = new Set(busy.filter((row) => clipStatusOf(row, now) === "recording").map((row) => row.sceneIndex))
  const toRead = wanted.filter((scene) => !recordingNow.has(scene.index))
  if (toRead.length === 0)
    throw new VoiceError(
      wanted.length === 1 ? "That scene is being recorded. Wait for it to finish." : "Those scenes are being recorded already.",
    )

  // The day's clips: those recorded, and those being recorded now for any of the creator's scripts.
  const recorded = await media.countGeneratedSince(db, userId, new Date(now.getTime() - DAY_MS), "audio")
  const [pending] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(scriptAudio)
    .innerJoin(scripts, eq(scripts.id, scriptAudio.scriptId))
    .where(
      and(
        eq(scripts.userId, userId),
        eq(scriptAudio.status, "recording"),
        gt(scriptAudio.updatedAt, new Date(now.getTime() - DRAW_TIMEOUT_MS)),
      ),
    )
  const left = MAX_CLIPS_PER_DAY - recorded - (pending?.count ?? 0)
  if (left < toRead.length) {
    throw new VoiceError(
      left <= 0
        ? `You have recorded, or are recording, ${MAX_CLIPS_PER_DAY} scenes in the last day, which is the most the studio can record for one creator. Try again tomorrow.`
        : `${toRead.length} scenes would take you past the ${MAX_CLIPS_PER_DAY} recordings the studio makes for one creator in a day: ${left} ${left === 1 ? "is" : "are"} left. Record fewer scenes now, or try again tomorrow.`,
    )
  }

  // Every recording takes its credit as its row is opened, or none is opened.
  const rows = await db.transaction(async (tx) => {
    const opened = await tx
      .insert(scriptAudio)
      .values(
        toRead.map((scene) => ({
          scriptId,
          sceneIndex: scene.index,
          narration: narrationOf(scene),
          voice,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .returning({ id: scriptAudio.id, sceneIndex: scriptAudio.sceneIndex })
    await charge(
      tx,
      userId,
      opened.map((row) => ({ what: "recording" as const, ref: row.id })),
      now,
    )
    return opened
  })
  return toRead.map((scene) => ({
    clipId: rows.find((row) => row.sceneIndex === scene.index)!.id,
    sceneIndex: scene.index,
    text: narrationOf(scene),
    language: script.language,
    voice,
  }))
}

/** Says that these clips are waiting their turn, not lost: the time a recording is given starts again. */
export async function keepClipsWaiting(db: Db, clipIds: string[], now = new Date()) {
  await db
    .update(scriptAudio)
    .set({ updatedAt: now })
    .where(and(inArray(scriptAudio.id, clipIds), eq(scriptAudio.status, "recording")))
}

/** Keeps the sound as the clip, with how long it plays. False when the clip was not waiting for it. */
export async function finishClip(db: Db, userId: string, clipId: string, sound: media.GeneratedFile, now = new Date()): Promise<boolean> {
  const [row] = await db.select().from(scriptAudio).where(eq(scriptAudio.id, clipId)).limit(1)
  if (!row || row.status !== "recording") return false
  const asset = await media.createGenerated(db, userId, sound)
  const updated = await db
    .update(scriptAudio)
    .set({ assetId: asset.id, durationMs: asset.durationMs, status: "recorded", errorMessage: null, updatedAt: now })
    .where(and(eq(scriptAudio.id, clipId), eq(scriptAudio.status, "recording")))
    .returning({ id: scriptAudio.id })
  if (updated.length === 0) {
    await media.discardUnused(db, userId, [asset.id])
    return false
  }
  return true
}

/** Records why there is no sound. False when the clip was not waiting for one. */
export async function failClip(db: Db, clipId: string, message: string, now = new Date()): Promise<boolean> {
  const updated = await db
    .update(scriptAudio)
    .set({ status: "failed", errorMessage: message, updatedAt: now })
    .where(and(eq(scriptAudio.id, clipId), eq(scriptAudio.status, "recording")))
    .returning({ id: scriptAudio.id })
  if (updated.length > 0) await refundQuietly(db, clipId)
  return updated.length > 0
}

/** Takes a clip out of the voice-over, sound and all. A clip being recorded stays. */
export async function removeClip(db: Db, userId: string, scriptId: string, clipId: string) {
  const [own] = await db
    .select({ id: scripts.id })
    .from(scripts)
    .where(and(eq(scripts.id, scriptId), eq(scripts.userId, userId)))
    .limit(1)
  if (!own) throw new VoiceError("That script is not here any more.")
  const [removed] = await db
    .delete(scriptAudio)
    .where(and(eq(scriptAudio.id, clipId), eq(scriptAudio.scriptId, scriptId), inArray(scriptAudio.status, ["recorded", "failed"])))
    .returning({ assetId: scriptAudio.assetId })
  if (removed?.assetId) await media.discardUnused(db, userId, [removed.assetId])
}

export type ClipView = {
  id: string
  sceneIndex: number
  /** The words it read. */
  narration: string
  voice: string
  status: ClipStatus
  errorMessage: string | null
  sound: MediaView | null
  /** How long it plays. */
  durationMs: number | null
  /** True when the scene's words have changed since, or the scene is gone. */
  stale: boolean
  createdAt: string
}

/** Every clip of a script, newest first (and scene by scene within one recording), with a link to each sound. The sounds are the owner's files. */
export async function clipsOf(db: Db, script: { id: string; userId: string; body: string }, now: Date): Promise<ClipView[]> {
  const rows = await db
    .select()
    .from(scriptAudio)
    .where(eq(scriptAudio.scriptId, script.id))
    .orderBy(desc(scriptAudio.createdAt), asc(scriptAudio.sceneIndex))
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
    const status = clipStatusOf(row, now)
    const scene = current[row.sceneIndex - 1]
    return {
      id: row.id,
      sceneIndex: row.sceneIndex,
      narration: row.narration,
      voice: row.voice,
      status,
      errorMessage: status === "failed" ? (row.errorMessage ?? "The recording was interrupted before it finished. Try again.") : null,
      sound: (row.assetId && views.get(row.assetId)) || null,
      durationMs: row.durationMs,
      stale: !scene || narrationOf(scene) !== row.narration,
      createdAt: row.createdAt.toISOString(),
    }
  })
}

/** A recorded clip as a storybook plays it: the words it reads, and a link to the sound good for an hour. */
export type Reading = { sceneIndex: number; narration: string; url: string }

/** What has been recorded of the creator's own script, the newest first. */
export async function readingsOf(db: Db, userId: string, scriptId: string): Promise<Reading[]> {
  const rows = await db
    .select({ sceneIndex: scriptAudio.sceneIndex, narration: scriptAudio.narration, assetId: scriptAudio.assetId })
    .from(scriptAudio)
    .innerJoin(scripts, eq(scripts.id, scriptAudio.scriptId))
    .where(and(eq(scriptAudio.scriptId, scriptId), eq(scripts.userId, userId), eq(scriptAudio.status, "recorded")))
    .orderBy(desc(scriptAudio.createdAt))
  const views = await media.viewAssets(
    db,
    userId,
    rows.flatMap((row) => row.assetId ?? []),
  )
  const urls = new Map(views.map((view) => [view.id, view.url]))
  return rows.flatMap(({ sceneIndex, narration, assetId }) => {
    const url = assetId && urls.get(assetId)
    return url ? [{ sceneIndex, narration, url }] : []
  })
}

/** How many stretches a clip's loudness is measured in: more than the widest player has columns for. */
const LEVELS = 160

/* How loud a clip is along its length (audioLevels), for the player to
   draw its wave, for anyone who can open the script. Empty when the sound
   is of a kind that cannot be measured; null when there is no such clip.
   The browser cannot measure it itself: the bucket lets a page play a
   sound but not read it. */
export async function clipLevels(db: Db, userId: string, scriptId: string, clipId: string): Promise<number[] | null> {
  const [sound] = await db
    .select({ key: mediaAssets.storageKey, mime: mediaAssets.mime })
    .from(scriptAudio)
    .innerJoin(scripts, eq(scripts.id, scriptAudio.scriptId))
    .innerJoin(mediaAssets, eq(mediaAssets.id, scriptAudio.assetId))
    .where(
      and(
        eq(scriptAudio.id, clipId),
        eq(scriptAudio.scriptId, scriptId),
        eq(scriptAudio.status, "recorded"),
        or(eq(scripts.userId, userId), eq(scripts.visibility, "public")),
      ),
    )
    .limit(1)
  if (!sound) return null
  return audioLevels(await storage.read(sound.key), sound.mime, LEVELS) ?? []
}

/** The sounds of a script's clips, for whoever deletes the script. */
export async function clipAssetIds(db: Db, scriptId: string): Promise<string[]> {
  const rows = await db.select({ assetId: scriptAudio.assetId }).from(scriptAudio).where(eq(scriptAudio.scriptId, scriptId))
  return rows.flatMap((row) => row.assetId ?? [])
}
