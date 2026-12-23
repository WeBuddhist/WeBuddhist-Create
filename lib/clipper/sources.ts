import "server-only"
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm"

import { ClipperError, clipViews, listClips, removeClipsOf, replaceProposals } from "@/lib/clipper/clips"
import {
  DEFAULT_LONGEST,
  isLongest,
  MAX_NOTE_LENGTH,
  MAX_PROPOSALS_PER_DAY,
  MAX_SOURCES_PER_DAY,
  MAX_SOURCE_MS,
  MAX_STEP_ATTEMPTS,
  MAX_TITLE_LENGTH,
  refusalForSource,
  SOUND_BITRATE,
  STEP_LEASE_MS,
  tidy,
  titleFromFilename,
  type Longest,
  type Proposal,
  type SourceSummary,
  type SourceVideo,
  type SourceView,
  type Word,
} from "@/lib/clipper/rules"
import { assertCanAfford, charge, refundQuietly } from "@/lib/credits"
import { PRICES, transcriptCredits } from "@/lib/credits/rules"
import type { Db } from "@/lib/db"
import { clipperClips, clipperSources, clipperTranscripts, mediaAssets, type ClipperSourceRow, type MediaAssetRow } from "@/lib/db/schema"
import * as media from "@/lib/media"

/* The videos creators bring to the Clipper, and what was heard in them.
   Every write of `clipper_sources` and `clipper_transcripts` is here; the
   clips are in lib/clipper/clips.ts.

   A source goes waiting → listening → choosing → ready, or to failed.

   The creator's part: `openSource` makes the row and the video's upload;
   the browser takes the sound out of the video and sends it through
   `openSound`; `startListening` hands the source to the worker as soon as
   the sound is in, while the video is still on its way up.
   `proposeAgain` sends a source that is ready back to choosing.

   The worker's part (lib/clipper/worker.ts): `claimStep` takes a step
   under a lease, so that two workers never do the same one and a worker
   that vanished is noticed; `keepTranscript` and `keepProposal` move the
   source on; `tryStepLater` and `giveUp` say what became of a step that
   failed. Each move names the status it moves from, so a source deleted
   or moved meanwhile is left alone.

   A source the creator deletes loses its files, its transcript and its
   clips at once and keeps its row for a day, because the day's allowance
   is counted from the rows.

   Credits (lib/credits.ts). Handing a source over takes two spends: the
   writing down, priced by the talk's length, and the first proposal.
   Proposing again takes the proposal's alone. `giveUp` returns what the
   step that failed had taken: both for a talk that could not be written
   down, the proposal's for a talk that was. */

export { ClipperError }

const DAY_MS = 24 * 60 * 60_000

const own = (userId: string, sourceId: string) =>
  and(eq(clipperSources.id, sourceId), eq(clipperSources.userId, userId), isNull(clipperSources.deletedAt))

async function ownSource(db: Pick<Db, "select">, userId: string, sourceId: string): Promise<ClipperSourceRow> {
  const [source] = await db.select().from(clipperSources).where(own(userId, sourceId)).limit(1)
  if (!source) throw new ClipperError("That video is not here any more.")
  return source
}

/** How many of the creator's videos the studio began listening to since `since`. Deleted ones count. */
async function listenedSince(db: Pick<Db, "select">, userId: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(clipperSources)
    .where(and(eq(clipperSources.userId, userId), sql`${clipperSources.proposedAt}[1] > ${since.toISOString()}::timestamptz`))
  return row?.count ?? 0
}

/** How many times clips were proposed for the creator since `since`, over all their videos. */
async function proposedSince(db: Pick<Db, "select">, userId: string, since: Date): Promise<number> {
  const [row] = await db
    .select({
      count: sql<number>`coalesce(sum((select count(*) from unnest(${clipperSources.proposedAt}) as asked(at) where asked.at > ${since.toISOString()}::timestamptz)), 0)::int`,
    })
    .from(clipperSources)
    .where(eq(clipperSources.userId, userId))
  return row?.count ?? 0
}

const tooManyToday = `The studio takes ${MAX_SOURCES_PER_DAY} videos from one creator in a day, and you have brought that many. Try again tomorrow.`

export type SourceRequest = {
  filename: string
  mime: string
  bytes: number
  /** As the browser measured them, when it could. */
  durationMs?: number | null
  width?: number | null
  height?: number | null
  note?: string
  longestSeconds?: number
}

/** Makes a source for a video and says how to send the video up. */
export async function openSource(db: Db, userId: string, request: SourceRequest, now = new Date()) {
  const refusal = refusalForSource({ type: request.mime, size: request.bytes }, request.durationMs)
  if (refusal) throw new ClipperError(refusal)
  // Asked here as well as when listening begins, so that nobody sends up an hour of video to be told no.
  if ((await listenedSince(db, userId, new Date(now.getTime() - DAY_MS))) >= MAX_SOURCES_PER_DAY) throw new ClipperError(tooManyToday)
  // The same for credits: nothing is taken until the sound has arrived, but a creator who could not pay is told now.
  await assertCanAfford(db, userId, listeningCredits(request.durationMs ?? null, null))

  const upload = await media.createUpload(db, userId, request, "source")
  const duration =
    request.durationMs && Number.isFinite(request.durationMs) && request.durationMs > 0 ? Math.round(request.durationMs) : null
  const [source] = await db
    .insert(clipperSources)
    .values({
      userId,
      videoAssetId: upload.assetId,
      title: titleFromFilename(request.filename),
      note: tidy(request.note ?? "", MAX_NOTE_LENGTH),
      longestSeconds: request.longestSeconds && isLongest(request.longestSeconds) ? request.longestSeconds : DEFAULT_LONGEST,
      durationMs: duration,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: clipperSources.id })
  return { sourceId: source.id, upload }
}

/** Says how to send a source's video up again, when the first upload never finished. */
export async function reopenVideo(db: Db, userId: string, sourceId: string, request: SourceRequest) {
  const source = await ownSource(db, userId, sourceId)
  const refusal = refusalForSource({ type: request.mime, size: request.bytes }, request.durationMs)
  if (refusal) throw new ClipperError(refusal)
  if (source.videoAssetId) {
    const [video] = await db.select({ status: mediaAssets.status }).from(mediaAssets).where(eq(mediaAssets.id, source.videoAssetId))
    if (video?.status === "ready") throw new ClipperError("This video is here already. Reload the page.")
    // What was left of the first upload goes before the room for the next is counted.
    await db.update(clipperSources).set({ videoAssetId: null }).where(eq(clipperSources.id, source.id))
    await media.discardUnused(db, userId, [source.videoAssetId])
  }
  const upload = await media.createUpload(db, userId, request, "source")
  await db.update(clipperSources).set({ videoAssetId: upload.assetId, updatedAt: new Date() }).where(eq(clipperSources.id, source.id))
  return { sourceId: source.id, upload }
}

/** Says how to send up the sound the browser took out of a source's video. */
export async function openSound(db: Db, userId: string, sourceId: string, request: { mime: string; bytes: number }) {
  const source = await ownSource(db, userId, sourceId)
  if (source.status !== "waiting" && source.status !== "failed")
    throw new ClipperError("The sound of this video is with the studio already. Reload the page.")
  const [heard] = await db
    .select({ id: clipperTranscripts.sourceId })
    .from(clipperTranscripts)
    .where(eq(clipperTranscripts.sourceId, source.id))
  if (heard) throw new ClipperError("This video has been written down already. Reload the page.")
  if (source.soundAssetId) {
    await db.update(clipperSources).set({ soundAssetId: null }).where(eq(clipperSources.id, source.id))
    await media.discardUnused(db, userId, [source.soundAssetId])
  }
  const upload = await media.createUpload(db, userId, { filename: `${source.id}.sound`, mime: request.mime, bytes: request.bytes }, "sound")
  await db.update(clipperSources).set({ soundAssetId: upload.assetId, updatedAt: new Date() }).where(eq(clipperSources.id, source.id))
  return upload
}

/* Hands a source to the worker: its sound has arrived, so it can be
   written down. Also how a source that failed while listening is tried
   again, as long as its sound was kept. */
export async function startListening(db: Db, userId: string, sourceId: string, now = new Date()) {
  const source = await ownSource(db, userId, sourceId)
  if (source.status === "listening" || source.status === "choosing") return
  if (source.status === "ready") throw new ClipperError("This video has been written down already. Reload the page.")
  const sound = source.soundAssetId ? await soundOf(db, source) : null
  if (!sound) throw new ClipperError("The sound of this video did not arrive. Bring the video again.")
  // A video listened to before counts already; only a new one takes from the day's videos.
  const since = new Date(now.getTime() - DAY_MS)
  if (source.proposedAt.length === 0 && (await listenedSince(db, userId, since)) >= MAX_SOURCES_PER_DAY)
    throw new ClipperError(tooManyToday)
  if (source.proposedAt.length > 0) await assertProposalsLeft(db, userId, since)
  await db.transaction(async (tx) => {
    const handed = await tx
      .update(clipperSources)
      .set({
        status: "listening",
        errorMessage: null,
        attempts: 0,
        lockedUntil: null,
        runAt: now,
        proposedAt: sql`array_append(${clipperSources.proposedAt}, ${now.toISOString()}::timestamptz)`,
        updatedAt: now,
      })
      .where(and(own(userId, sourceId), inArray(clipperSources.status, ["waiting", "failed"])))
      .returning({ id: clipperSources.id })
    // Handed over by another request meanwhile: that one took the credits.
    if (handed.length === 0) return
    await charge(
      tx,
      userId,
      [
        { what: "transcript", ref: source.id, credits: listeningCredits(source.durationMs, sound.bytes) - PRICES.clips },
        { what: "clips", ref: source.id },
      ],
      now,
    )
  })
}

/* What handing a source over takes: the writing down, by the talk's
   length, and the first proposal. The length is the browser's measure;
   failing that it is worked out from the sound, at the rate the browser
   encodes it, and never counted as more than the longest talk the Clipper
   takes. With neither, the shortest talk's price: enough to ask whether a
   creator has anything left. */
function listeningCredits(durationMs: number | null, soundBytes: number | null): number {
  const measured = durationMs && Number.isFinite(durationMs) && durationMs > 0 ? durationMs : null
  const worked = soundBytes ? (soundBytes / (SOUND_BITRATE / 8)) * 1000 : 0
  return transcriptCredits(Math.min(measured ?? worked, MAX_SOURCE_MS)) + PRICES.clips
}

async function assertProposalsLeft(db: Pick<Db, "select">, userId: string, since: Date) {
  if ((await proposedSince(db, userId, since)) >= MAX_PROPOSALS_PER_DAY)
    throw new ClipperError(
      `Clips have been proposed for you ${MAX_PROPOSALS_PER_DAY} times in the last day, which is the most the studio does for one creator. Try again tomorrow.`,
    )
}

/* Sends a source back to choosing: the same transcript is read again,
   with what the creator now asks for. The clips they changed, marked
   themselves or had made stay (clips.ts, replaceProposals). */
export async function proposeAgain(
  db: Db,
  userId: string,
  sourceId: string,
  asked: { note?: string; longestSeconds?: number } = {},
  now = new Date(),
) {
  const source = await ownSource(db, userId, sourceId)
  if (source.status === "choosing") return
  if (source.status !== "ready") throw new ClipperError("This video has not been written down yet.")
  await assertProposalsLeft(db, userId, new Date(now.getTime() - DAY_MS))
  await db.transaction(async (tx) => {
    const sent = await tx
      .update(clipperSources)
      .set({
        status: "choosing",
        errorMessage: null,
        attempts: 0,
        lockedUntil: null,
        runAt: now,
        ...(asked.note !== undefined ? { note: tidy(asked.note, MAX_NOTE_LENGTH) } : {}),
        ...(asked.longestSeconds !== undefined && isLongest(asked.longestSeconds) ? { longestSeconds: asked.longestSeconds } : {}),
        proposedAt: sql`array_append(${clipperSources.proposedAt}, ${now.toISOString()}::timestamptz)`,
        updatedAt: now,
      })
      .where(and(own(userId, sourceId), eq(clipperSources.status, "ready")))
      .returning({ id: clipperSources.id })
    if (sent.length === 0) return
    await charge(tx, userId, [{ what: "clips", ref: source.id }], now)
  })
}

export async function renameSource(db: Db, userId: string, sourceId: string, title: string) {
  const name = tidy(title, MAX_TITLE_LENGTH)
  if (!name) throw new ClipperError("A video needs a title.")
  const renamed = await db
    .update(clipperSources)
    .set({ title: name, updatedAt: new Date() })
    .where(own(userId, sourceId))
    .returning({ id: clipperSources.id })
  if (renamed.length === 0) throw new ClipperError("That video is not here any more.")
}

/** Deletes a source: its video, its sound, its transcript and its clips go at once. */
export async function deleteSource(db: Db, userId: string, sourceId: string, now = new Date()) {
  const [source] = await db.select().from(clipperSources).where(own(userId, sourceId)).limit(1)
  if (!source) return
  await db
    .update(clipperSources)
    .set({ deletedAt: now, videoAssetId: null, soundAssetId: null, lockedUntil: null, updatedAt: now })
    .where(eq(clipperSources.id, source.id))
  await db.delete(clipperTranscripts).where(eq(clipperTranscripts.sourceId, source.id))
  await removeClipsOf(db, source)
  await media.discardUnused(
    db,
    userId,
    [source.videoAssetId, source.soundAssetId].flatMap((id) => id ?? []),
  )
}

const summaryOf = (source: ClipperSourceRow, clips: number): SourceSummary => ({
  id: source.id,
  title: source.title,
  status: source.status,
  message: source.errorMessage,
  durationMs: source.durationMs,
  clipCount: clips,
  createdAt: source.createdAt.toISOString(),
})

/** The creator's videos, newest first. */
export async function listSources(db: Pick<Db, "select">, userId: string): Promise<SourceSummary[]> {
  const rows = await db
    // Named in full: inside the brackets a bare "id" would be the clip's own.
    .select({
      source: clipperSources,
      clips: sql<number>`(select count(*) from clipper_clips where clipper_clips.source_id = clipper_sources.id)::int`,
    })
    .from(clipperSources)
    .where(and(eq(clipperSources.userId, userId), isNull(clipperSources.deletedAt)))
    .orderBy(desc(clipperSources.createdAt))
  return rows.map((row) => summaryOf(row.source, row.clips))
}

async function videoOf(db: Pick<Db, "select">, source: ClipperSourceRow): Promise<SourceVideo> {
  if (!source.videoAssetId) return { state: "missing" }
  const [video] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, source.videoAssetId))
  if (video?.status === "ready") {
    const view = await media.toView(video, null)
    return { state: "ready", url: view.url, width: view.width, height: view.height, bytes: view.bytes, filename: view.filename }
  }
  if (video?.status === "uploading") return { state: "uploading", assetId: video.id, bytes: video.bytes, filename: video.originalFilename }
  return { state: "missing" }
}

/** One source as its page shows it, or null when it is not the creator's or is gone. */
export async function getSource(db: Pick<Db, "select">, userId: string, sourceId: string, now = new Date()): Promise<SourceView | null> {
  const [source] = await db.select().from(clipperSources).where(own(userId, sourceId)).limit(1)
  if (!source) return null
  const [clips, video, [heard], sound, proposed] = await Promise.all([
    listClips(db, source.id).then((rows) => clipViews(db, rows)),
    videoOf(db, source),
    db.select({ id: clipperTranscripts.sourceId }).from(clipperTranscripts).where(eq(clipperTranscripts.sourceId, source.id)),
    soundOf(db, source),
    proposedSince(db, userId, new Date(now.getTime() - DAY_MS)),
  ])
  return {
    ...summaryOf(source, clips.length),
    note: source.note,
    longestSeconds: isLongest(source.longestSeconds) ? source.longestSeconds : (DEFAULT_LONGEST as Longest),
    language: source.language,
    video,
    heard: !!heard,
    retryable: source.status === "failed" && !!sound,
    clips,
    proposalsLeft: Math.max(0, MAX_PROPOSALS_PER_DAY - proposed),
  }
}

/** The words heard in a source, or null when it has not been written down. */
export async function wordsOfSource(db: Pick<Db, "select">, userId: string, sourceId: string): Promise<Word[] | null> {
  const [found] = await db
    .select({ words: clipperTranscripts.words })
    .from(clipperTranscripts)
    .innerJoin(clipperSources, eq(clipperSources.id, clipperTranscripts.sourceId))
    .where(own(userId, sourceId))
    .limit(1)
  return found?.words ?? null
}

/* The worker's part. */

const inProgress = inArray(clipperSources.status, ["listening", "choosing"])
const free = (now: Date) =>
  and(
    isNull(clipperSources.deletedAt),
    inProgress,
    or(isNull(clipperSources.lockedUntil), lt(clipperSources.lockedUntil, now)),
    or(isNull(clipperSources.runAt), lte(clipperSources.runAt, now)),
  )

/** Sources with a step nobody holds and whose time has come, oldest first. */
export async function dueSources(db: Pick<Db, "select">, now = new Date(), limit = 5): Promise<string[]> {
  const rows = await db
    .select({ id: clipperSources.id })
    .from(clipperSources)
    .where(free(now))
    .orderBy(asc(clipperSources.runAt))
    .limit(limit)
  return rows.map((row) => row.id)
}

/** Whether a source has a step that could be taken now: what a page that is watching it asks. */
export const isDue = (source: Pick<ClipperSourceRow, "status" | "lockedUntil" | "runAt">, now = new Date()) =>
  (source.status === "listening" || source.status === "choosing") &&
  (!source.lockedUntil || source.lockedUntil < now) &&
  (!source.runAt || source.runAt <= now)

/** The same question by id, in one query. */
export async function hasDueStep(db: Pick<Db, "select">, userId: string, sourceId: string, now = new Date()): Promise<boolean> {
  const [row] = await db
    .select({ id: clipperSources.id })
    .from(clipperSources)
    .where(and(eq(clipperSources.id, sourceId), eq(clipperSources.userId, userId), free(now)))
    .limit(1)
  return !!row
}

/* Takes the step a source is at, for STEP_LEASE_MS. Null when there is
   none to take: it is held, not due, done, or the source is gone. */
export async function claimStep(db: Db, sourceId: string, now = new Date()): Promise<ClipperSourceRow | null> {
  const [claimed] = await db
    .update(clipperSources)
    .set({ lockedUntil: new Date(now.getTime() + STEP_LEASE_MS), attempts: sql`${clipperSources.attempts} + 1`, updatedAt: now })
    .where(and(eq(clipperSources.id, sourceId), free(now)))
    .returning()
  return claimed ?? null
}

/** The sound of a source, once it has arrived whole. */
export async function soundOf(db: Pick<Db, "select">, source: Pick<ClipperSourceRow, "soundAssetId">): Promise<MediaAssetRow | null> {
  if (!source.soundAssetId) return null
  const [sound] = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, source.soundAssetId), eq(mediaAssets.status, "ready")))
  return sound ?? null
}

/** Whether what was heard runs longer than a source may: the length the browser gave is the creator's word, this is the talk's. */
export const runsTooLong = (words: Word[]) => words.length > 0 && words[words.length - 1].end > MAX_SOURCE_MS + 60_000

/* Keeps what was heard and moves the source on to choosing, still held by
   the worker that heard it. The sound has done its work and is removed.
   False when the source was deleted or moved meanwhile. */
export async function keepTranscript(
  db: Db,
  source: ClipperSourceRow,
  heard: { service: string; words: Word[]; language: string | null },
  now = new Date(),
): Promise<boolean> {
  const kept = await db.transaction(async (tx) => {
    const [moved] = await tx
      .update(clipperSources)
      .set({
        status: "choosing",
        language: heard.language,
        durationMs: source.durationMs ?? heard.words[heard.words.length - 1]?.end ?? null,
        soundAssetId: null,
        attempts: 1,
        lockedUntil: new Date(now.getTime() + STEP_LEASE_MS),
        errorMessage: null,
        updatedAt: now,
      })
      .where(and(eq(clipperSources.id, source.id), eq(clipperSources.status, "listening"), isNull(clipperSources.deletedAt)))
      .returning({ id: clipperSources.id })
    if (!moved) return false
    await tx
      .insert(clipperTranscripts)
      .values({ sourceId: source.id, service: heard.service, words: heard.words, createdAt: now })
      .onConflictDoUpdate({ target: clipperTranscripts.sourceId, set: { service: heard.service, words: heard.words, createdAt: now } })
    return true
  })
  if (kept && source.soundAssetId) await media.discardUnused(db, source.userId, [source.soundAssetId])
  return kept
}

/** Keeps what was proposed and lets the source go: it is ready. Returns how many clips were added. */
export async function keepProposal(
  db: Db,
  source: ClipperSourceRow,
  proposals: Proposal[],
  by: { model: string; usage: Record<string, number> },
  now = new Date(),
): Promise<number> {
  return db.transaction(async (tx) => {
    const [moved] = await tx
      .update(clipperSources)
      .set({
        status: "ready",
        errorMessage: null,
        attempts: 0,
        lockedUntil: null,
        runAt: null,
        model: by.model,
        usage: by.usage,
        updatedAt: now,
      })
      .where(and(eq(clipperSources.id, source.id), eq(clipperSources.status, "choosing"), isNull(clipperSources.deletedAt)))
      .returning({ id: clipperSources.id })
    if (!moved) return 0
    const added = await replaceProposals(tx, source, proposals, now)
    if (added === 0) {
      const [{ left }] = await tx
        .select({ left: sql<number>`count(*)::int` })
        .from(clipperClips)
        .where(eq(clipperClips.sourceId, source.id))
      if (left === 0)
        await tx
          .update(clipperSources)
          .set({
            errorMessage:
              "No passage of this talk stood out as a clip on its own. Mark your own in the transcript, or ask again with a note on what to look for.",
          })
          .where(eq(clipperSources.id, source.id))
    }
    return added
  })
}

/** Lets go of a step that failed for now, to be taken again after `delayMs`. */
export async function tryStepLater(db: Db, source: ClipperSourceRow, delayMs: number, now = new Date()) {
  await db
    .update(clipperSources)
    .set({ lockedUntil: null, runAt: new Date(now.getTime() + delayMs), updatedAt: now })
    .where(and(eq(clipperSources.id, source.id), eq(clipperSources.status, source.status)))
}

/* Ends a step that will not succeed. A source that could not be written
   down has failed; `keepSound` says whether trying again as it is could
   help. One that was written down and could not have clips proposed is
   ready all the same: its transcript is there to mark clips in, and
   proposing can be asked for again. */
export async function giveUp(db: Db, source: ClipperSourceRow, message: string, { keepSound = false } = {}, now = new Date()) {
  const dropSound = source.status === "listening" && !keepSound
  const ended = await db
    .update(clipperSources)
    .set({
      status: source.status === "choosing" ? "ready" : "failed",
      errorMessage: message,
      attempts: 0,
      lockedUntil: null,
      runAt: null,
      ...(dropSound ? { soundAssetId: null } : {}),
      updatedAt: now,
    })
    .where(and(eq(clipperSources.id, source.id), eq(clipperSources.status, source.status)))
    .returning({ id: clipperSources.id })
  // What the step took comes back: the writing down and its proposal, or the proposal alone.
  if (ended.length > 0) await refundQuietly(db, source.id, source.status === "listening" ? 2 : 1)
  if (dropSound && source.soundAssetId) await media.discardUnused(db, source.userId, [source.soundAssetId])
}

/** Whether a step has been tried as often as it may be. */
export const triedEnough = (source: Pick<ClipperSourceRow, "attempts">) => source.attempts >= MAX_STEP_ATTEMPTS

/* The hourly tidying. A source still waiting for its sound after a day
   was abandoned (a closed tab, a browser that could not read the video):
   it is deleted as its creator would. A deleted source's row goes once
   the day it counted towards is over. */
export async function cleanUpSources(db: Db, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - DAY_MS)
  const abandoned = await db
    .select({ id: clipperSources.id, userId: clipperSources.userId })
    .from(clipperSources)
    .where(and(isNull(clipperSources.deletedAt), eq(clipperSources.status, "waiting"), lt(clipperSources.updatedAt, cutoff)))
    .limit(50)
  for (const source of abandoned) await deleteSource(db, source.userId, source.id, now)
  const gone = await db
    .delete(clipperSources)
    .where(and(isNotNull(clipperSources.deletedAt), lt(clipperSources.deletedAt, cutoff)))
    .returning({ id: clipperSources.id })
  return abandoned.length + gone.length
}
