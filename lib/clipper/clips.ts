import "server-only"
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm"

import { cuesOf, tidyEdits } from "@/lib/clipper/captions"
import {
  CLIP_MIME,
  clipFilename,
  cutOfSentences,
  DEFAULT_SHAPE,
  isShape,
  MAX_TITLE_LENGTH,
  moveEdge,
  refusalForClip,
  sameMade,
  sentences,
  tidy,
  tidyFocus,
  tidySpread,
  titleFromWords,
  type CaptionEdits,
  type ClipView,
  type Edge,
  type Made,
  type Proposal,
  type Shape,
} from "@/lib/clipper/rules"
import type { Db, Executor } from "@/lib/db"
import { clipperClips, clipperSources, clipperTranscripts, mediaAssets, type ClipperClipRow, type MediaAssetRow } from "@/lib/db/schema"
import * as media from "@/lib/media"
import * as storage from "@/lib/storage"

/* The clips of a source: a start and an end, a title, and who chose
   them. Every write of the `clipper_clips` table is here.

   The AI proposes clips and the creator marks their own. A proposal the
   creator never touched gives way to the next proposal; anything they
   changed, marked themselves or had made stays (`replaceProposals`).
   Every edge a creator moves lands on a sentence of the transcript, so a
   clip never begins or ends inside a word.

   A clip is made into a video in the creator's browser
   (lib/clipper/make.ts) and arrives as an ordinary upload: `openClipFile`
   says where to send it and `keepClipFile` ties the file that arrived to
   its clip. The file is checked as every upload is before it is called
   ready (lib/media.ts). It counts against the creator's allowance for
   posts, because posting it is what it is for. The start, end, shape and
   captions it was made from are kept beside it, so a clip changed
   afterwards shows that its video is of the earlier cut. */

/** A refusal the creator should read, as opposed to a bug. */
export class ClipperError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ClipperError"
  }
}

const shapeOf = (row: Pick<ClipperClipRow, "shape">): Shape => (isShape(row.shape) ? row.shape : DEFAULT_SHAPE)

/** What a clip would be made from now. */
const standing = (row: ClipperClipRow): Made => ({
  startMs: row.startMs,
  endMs: row.endMs,
  shape: shapeOf(row),
  focus: row.focus,
  spread: row.spread,
  captions: row.captions ? row.captionEdits : null,
})

async function clipView(row: ClipperClipRow, file: MediaAssetRow | null): Promise<ClipView> {
  const shape = shapeOf(row)
  const made = row.madeFrom && isShape(row.madeFrom.shape) ? { ...row.madeFrom, shape: row.madeFrom.shape } : null
  const signed = file !== null && storage.isStorageConfigured()
  return {
    id: row.id,
    startMs: row.startMs,
    endMs: row.endMs,
    title: row.title,
    reason: row.reason,
    origin: row.origin === "own" ? "own" : "proposed",
    edited: row.editedAt !== null,
    status: row.status,
    shape,
    focus: tidyFocus(shape, row.focus),
    spread: tidySpread(shape, row.spread),
    captions: row.captions,
    captionEdits: row.captionEdits,
    file: file && {
      assetId: file.id,
      url: signed ? await storage.presignGet(file.storageKey) : null,
      downloadUrl: signed ? await storage.presignGet(file.storageKey, 60 * 60, clipFilename(row.title)) : null,
      bytes: file.bytes,
      current: made !== null && sameMade(made, standing(row)),
    },
  }
}

/** Clips as the pages see them, each with the video made of it where there is one. */
export async function clipViews(db: Pick<Db, "select">, rows: ClipperClipRow[]): Promise<ClipView[]> {
  const ids = rows.flatMap((row) => (row.status === "made" && row.assetId ? [row.assetId] : []))
  const files = ids.length
    ? await db
        .select()
        .from(mediaAssets)
        .where(and(inArray(mediaAssets.id, ids), eq(mediaAssets.status, "ready")))
    : []
  return Promise.all(rows.map((row) => clipView(row, files.find((file) => file.id === row.assetId) ?? null)))
}

const viewOf = async (db: Pick<Db, "select">, row: ClipperClipRow) => (await clipViews(db, [row]))[0]

/** A source's clips in the order of the talk. */
export async function listClips(db: Pick<Db, "select">, sourceId: string): Promise<ClipperClipRow[]> {
  return db
    .select()
    .from(clipperClips)
    .where(eq(clipperClips.sourceId, sourceId))
    .orderBy(asc(clipperClips.startMs), asc(clipperClips.createdAt))
}

/* Puts a new proposal in the place of the last: the proposed clips the
   creator never touched go, and of the new ones those that mostly cover a
   clip that stayed are left out. Returns how many were added. */
export async function replaceProposals(db: Executor, source: { id: string; userId: string }, proposals: Proposal[], now = new Date()) {
  await db
    .delete(clipperClips)
    .where(
      and(
        eq(clipperClips.sourceId, source.id),
        eq(clipperClips.origin, "proposed"),
        eq(clipperClips.status, "proposed"),
        isNull(clipperClips.editedAt),
      ),
    )
  const kept = await db
    .select({ startMs: clipperClips.startMs, endMs: clipperClips.endMs })
    .from(clipperClips)
    .where(eq(clipperClips.sourceId, source.id))
  const fresh = proposals.filter(
    (proposal) =>
      !kept.some((clip) => {
        const shared = Math.min(proposal.endMs, clip.endMs) - Math.max(proposal.startMs, clip.startMs)
        return shared > Math.min(proposal.endMs - proposal.startMs, clip.endMs - clip.startMs) / 2
      }),
  )
  if (fresh.length === 0) return 0
  await db.insert(clipperClips).values(
    fresh.map((proposal, sort) => ({
      sourceId: source.id,
      userId: source.userId,
      startMs: proposal.startMs,
      endMs: proposal.endMs,
      title: proposal.title,
      reason: proposal.reason,
      origin: "proposed",
      shape: DEFAULT_SHAPE,
      sort,
      createdAt: now,
      updatedAt: now,
    })),
  )
  return fresh.length
}

/** Takes every clip of a source away, with the videos made of them: the source is being deleted. */
export async function removeClipsOf(db: Db, source: { id: string; userId: string }) {
  const gone = await db.delete(clipperClips).where(eq(clipperClips.sourceId, source.id)).returning({ assetId: clipperClips.assetId })
  await media.discardUnused(
    db,
    source.userId,
    gone.flatMap((clip) => clip.assetId ?? []),
  )
}

/** The creator's own clip, and the words of the talk it is cut from. */
async function ownClip(db: Pick<Db, "select">, userId: string, clipId: string) {
  const [found] = await db
    .select({ clip: clipperClips, words: clipperTranscripts.words })
    .from(clipperClips)
    .innerJoin(clipperSources, eq(clipperSources.id, clipperClips.sourceId))
    .innerJoin(clipperTranscripts, eq(clipperTranscripts.sourceId, clipperClips.sourceId))
    .where(and(eq(clipperClips.id, clipId), eq(clipperClips.userId, userId), isNull(clipperSources.deletedAt)))
    .limit(1)
  if (!found) throw new ClipperError("That clip is not here any more. Reload the page.")
  return found
}

/* Moves one end of a clip by one sentence, earlier or later. Refuses a
   move that would leave the talk, cross the clip's other end, or make the
   clip shorter or longer than a clip may be. */
export async function moveClipEdge(
  db: Db,
  userId: string,
  clipId: string,
  edge: Edge,
  direction: "earlier" | "later",
  now = new Date(),
): Promise<ClipView> {
  const { clip, words } = await ownClip(db, userId, clipId)
  if (clip.status === "making") throw new ClipperError("That clip is being made. Wait for it to finish.")
  const moved = moveEdge(words, sentences(words), { startMs: clip.startMs, endMs: clip.endMs }, edge, direction)
  if (!moved || (moved.startMs === clip.startMs && moved.endMs === clip.endMs))
    throw new ClipperError(
      edge === "start" && direction === "earlier"
        ? "The clip already begins where the talk does."
        : edge === "end" && direction === "later"
          ? "The clip already ends where the talk does."
          : "A clip is at least one sentence long.",
    )
  const refusal = refusalForClip(moved)
  if (refusal) throw new ClipperError(refusal)
  const [saved] = await db
    .update(clipperClips)
    .set({ startMs: moved.startMs, endMs: moved.endMs, editedAt: now, updatedAt: now })
    .where(and(eq(clipperClips.id, clip.id), eq(clipperClips.startMs, clip.startMs), eq(clipperClips.endMs, clip.endMs)))
    .returning()
  if (!saved) throw new ClipperError("That clip changed while you were looking at it. Reload the page.")
  return viewOf(db, saved)
}

/** Marks the sentences from `first` to `last` of a source as a clip of the creator's own. */
export async function addClip(
  db: Db,
  userId: string,
  sourceId: string,
  range: { first: number; last: number },
  now = new Date(),
): Promise<ClipView> {
  const [found] = await db
    .select({ words: clipperTranscripts.words })
    .from(clipperSources)
    .innerJoin(clipperTranscripts, eq(clipperTranscripts.sourceId, clipperSources.id))
    .where(and(eq(clipperSources.id, sourceId), eq(clipperSources.userId, userId), isNull(clipperSources.deletedAt)))
    .limit(1)
  if (!found) throw new ClipperError("That video is not here any more, or has not been written down yet.")
  const all = sentences(found.words)
  const { first, last } = range
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last > all.length || first > last)
    throw new ClipperError("Those sentences are not in the talk. Reload the page.")
  const cut = cutOfSentences(found.words, all, first, last)
  const refusal = refusalForClip(cut)
  if (refusal) throw new ClipperError(refusal)
  const [{ next }] = await db
    .select({ next: sql<number>`coalesce(max(${clipperClips.sort}), -1)::int + 1` })
    .from(clipperClips)
    .where(eq(clipperClips.sourceId, sourceId))
  const text = all
    .slice(first - 1, last)
    .map((sentence) => sentence.text)
    .join(" ")
  const [saved] = await db
    .insert(clipperClips)
    .values({
      sourceId,
      userId,
      ...cut,
      title: titleFromWords(text),
      origin: "own",
      shape: DEFAULT_SHAPE,
      sort: next,
      editedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  return viewOf(db, saved)
}

export async function renameClip(db: Db, userId: string, clipId: string, title: string, now = new Date()): Promise<ClipView> {
  const name = tidy(title, MAX_TITLE_LENGTH)
  if (!name) throw new ClipperError("A clip needs a title.")
  const [saved] = await db
    .update(clipperClips)
    .set({ title: name, editedAt: now, updatedAt: now })
    .where(and(eq(clipperClips.id, clipId), eq(clipperClips.userId, userId)))
    .returning()
  if (!saved) throw new ClipperError("That clip is not here any more. Reload the page.")
  return viewOf(db, saved)
}

/* Says how the clip's picture is to be shaped. A video already made of it
   stays, and shows as made from the earlier shape. */
export async function shapeClip(
  db: Db,
  userId: string,
  clipId: string,
  to: { shape: string; focus: number; spread: number },
  now = new Date(),
): Promise<ClipView> {
  if (!isShape(to.shape)) throw new ClipperError("That is not a shape a clip can have.")
  const [saved] = await db
    .update(clipperClips)
    .set({
      shape: to.shape,
      focus: tidyFocus(to.shape, to.focus),
      spread: tidySpread(to.shape, to.spread),
      editedAt: now,
      updatedAt: now,
    })
    .where(and(eq(clipperClips.id, clipId), eq(clipperClips.userId, userId)))
    .returning()
  if (!saved) throw new ClipperError("That clip is not here any more. Reload the page.")
  return viewOf(db, saved)
}

/* Says whether the clip's words are written on its picture, and which
   lines the creator has put right. Only corrections of lines the talk
   has, that differ from what was heard, are kept: the rest are dropped
   here, so nothing stale gathers. Turning captions off keeps the
   corrections for when they are turned on again. */
export async function captionClip(
  db: Db,
  userId: string,
  clipId: string,
  to: { on: boolean; edits: CaptionEdits },
  now = new Date(),
): Promise<ClipView> {
  const { clip, words } = await ownClip(db, userId, clipId)
  const [saved] = await db
    .update(clipperClips)
    .set({ captions: to.on, captionEdits: tidyEdits(cuesOf(words, sentences(words)), to.edits), editedAt: now, updatedAt: now })
    .where(eq(clipperClips.id, clip.id))
    .returning()
  if (!saved) throw new ClipperError("That clip is not here any more. Reload the page.")
  return viewOf(db, saved)
}

/** The clip, if it is the creator's and its video has not been deleted. */
async function ownRow(db: Pick<Db, "select">, userId: string, clipId: string): Promise<ClipperClipRow> {
  const [found] = await db
    .select({ clip: clipperClips })
    .from(clipperClips)
    .innerJoin(clipperSources, eq(clipperSources.id, clipperClips.sourceId))
    .where(and(eq(clipperClips.id, clipId), eq(clipperClips.userId, userId), isNull(clipperSources.deletedAt)))
    .limit(1)
  if (!found) throw new ClipperError("That clip is not here any more. Reload the page.")
  return found.clip
}

/* The creator's browser has made a clip and says how large the file is:
   it is told where to send it, as for any upload. Nothing about the clip
   changes until the file has arrived and `keepClipFile` is told. */
export async function openClipFile(
  db: Db,
  userId: string,
  clipId: string,
  file: { bytes: number; width?: number; height?: number; durationMs?: number },
) {
  const clip = await ownRow(db, userId, clipId)
  try {
    return await media.createUpload(db, userId, { ...file, filename: clipFilename(clip.title), mime: CLIP_MIME })
  } catch (error) {
    if (error instanceof media.MediaError) throw new ClipperError(error.message)
    throw error
  }
}

/* Ties a file that has arrived to its clip: the clip is `made`. The file
   must be the creator's own, a video, and whole (lib/media.ts has checked
   it by then). `made` is what the browser made it from; it is kept as
   said only if it is what the clip still is or was, and a clip changed
   meanwhile shows its video as of the earlier cut. The video made before
   goes, unless a post is using it. */
export async function keepClipFile(
  db: Db,
  userId: string,
  clipId: string,
  assetId: string,
  made: Made,
  now = new Date(),
): Promise<ClipView> {
  const clip = await ownRow(db, userId, clipId)
  const [file] = await media.readyAssets(db, userId, [assetId])
  if (!file || file.kind !== "video" || file.mime !== CLIP_MIME) throw new ClipperError("The clip did not arrive whole. Make it again.")
  const [taken] = await db
    .select({ id: clipperClips.id })
    .from(clipperClips)
    .where(and(eq(clipperClips.assetId, assetId), sql`${clipperClips.id} <> ${clip.id}`))
    .limit(1)
  if (taken) throw new ClipperError("That file is already another clip's.")
  const [saved] = await db
    .update(clipperClips)
    .set({
      status: "made",
      assetId,
      madeFrom: {
        startMs: made.startMs,
        endMs: made.endMs,
        shape: made.shape,
        focus: tidyFocus(made.shape, made.focus),
        spread: tidySpread(made.shape, made.spread),
        captions: made.captions ?? null,
      },
      errorMessage: null,
      updatedAt: now,
    })
    .where(eq(clipperClips.id, clip.id))
    .returning()
  if (clip.assetId && clip.assetId !== assetId) await media.discardUnused(db, userId, [clip.assetId])
  return viewOf(db, saved)
}

/** The made video of a clip, for a post to carry: the clip's title and its file. Refuses a clip that has not been made. */
export async function madeClip(db: Pick<Db, "select">, userId: string, clipId: string): Promise<{ title: string; assetId: string }> {
  const clip = await ownRow(db, userId, clipId)
  const [file] = clip.status === "made" && clip.assetId ? await media.readyAssets(db, userId, [clip.assetId]) : []
  if (!file) throw new ClipperError("Make the clip first, then post it.")
  return { title: clip.title, assetId: file.id }
}

/** Removes a clip, and the video made of it if there is one and no post is using it. The source is untouched. */
export async function removeClip(db: Db, userId: string, clipId: string) {
  const [gone] = await db
    .delete(clipperClips)
    .where(and(eq(clipperClips.id, clipId), eq(clipperClips.userId, userId)))
    .returning({ assetId: clipperClips.assetId })
  if (gone?.assetId) await media.discardUnused(db, userId, [gone.assetId])
}
