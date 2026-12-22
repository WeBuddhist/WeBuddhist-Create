import "server-only"
import { randomUUID } from "node:crypto"
import { and, eq, gt, inArray, lt, notExists, or, sql } from "drizzle-orm"

import type { Db } from "@/lib/db"
import { MAX_SOUND_BYTES, MAX_SOURCE_BYTES, SOUND_MIMES, SOURCE_MIMES, SOURCE_QUOTA_BYTES } from "@/lib/clipper/rules"
import {
  clipperClips,
  clipperSources,
  mediaAssets,
  postMedia,
  scriptCharacters,
  scriptAudio,
  scriptFrames,
  storybooks,
  type MediaAssetRow,
} from "@/lib/db/schema"
import {
  AUDIO_MIMES,
  IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  PART_BYTES,
  SINGLE_UPLOAD_MAX_BYTES,
  STORAGE_QUOTA_BYTES,
  mediaKindOf,
  type MediaView,
} from "@/lib/media-rules"
import { imageSize, mimesAgree, sniffMime } from "@/lib/media-sniff"
import * as storage from "@/lib/storage"

/* A creator's files. An upload is three steps, and the file itself never
   touches this server:

     createUpload    checks the claim (type, size, room left), makes the row
                     and hands back where to send the bytes
     (the browser sends them straight to the bucket)
     completeUpload  looks at what actually arrived, and only then calls
                     the file ready

   Every function takes the signed-in user's id and touches only that
   user's rows.

   A creator has two rooms. "posts" holds what they post and what the
   studio makes for them. "sources" is the larger room for the long videos
   the Clipper cuts from, and each talk's sound beside its video
   (lib/clipper/rules.ts); filling one leaves the other as it was. */

/** A refusal the creator should read, as opposed to a bug. */
export class MediaError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MediaError"
  }
}

export type UploadRequest = {
  filename: string
  mime: string
  bytes: number
  /** As the browser measured them; advice only until the server has looked. */
  width?: number | null
  height?: number | null
  durationMs?: number | null
}

/** What an upload is for: a post, or the Clipper's video or the sound taken out of it. */
export type UploadAs = "post" | "source" | "sound"
export type Allowance = "posts" | "sources"

export type UploadPlan = {
  assetId: string
  kind: "image" | "video" | "audio"
  upload: { type: "single"; url: string } | { type: "multipart"; partBytes: number; partCount: number }
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "audio/wav": "wav",
  "audio/mpeg": "mp3",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
}

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000).toLocaleString("en")} MB`

export async function storageUsed(db: Db, userId: string, allowance: Allowance = "posts") {
  const [row] = await db
    .select({ bytes: sql<string>`coalesce(sum(${mediaAssets.bytes}), 0)` })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.userId, userId), eq(mediaAssets.allowance, allowance), inArray(mediaAssets.status, ["uploading", "ready"])))
  return Number(row.bytes)
}

const gigabytes = (bytes: number) => `${(bytes / 1_000_000_000).toLocaleString("en", { maximumFractionDigits: 1 })} GB`

/** What kind of file this upload is and how large it may be, or a refusal. */
function admit(request: UploadRequest, as: UploadAs): { kind: UploadPlan["kind"]; allowance: Allowance } {
  if (!Number.isInteger(request.bytes) || request.bytes <= 0) throw new MediaError("That file is empty.")
  if (as === "source") {
    if (!(SOURCE_MIMES as readonly string[]).includes(request.mime)) throw new MediaError("The Clipper takes MP4 and MOV video.")
    if (request.bytes > MAX_SOURCE_BYTES)
      throw new MediaError(`A video can be up to ${gigabytes(MAX_SOURCE_BYTES)}; this one is ${gigabytes(request.bytes)}.`)
    return { kind: "video", allowance: "sources" }
  }
  if (as === "sound") {
    if (!(SOUND_MIMES as readonly string[]).includes(request.mime) || request.bytes > MAX_SOUND_BYTES)
      throw new MediaError(
        "The sound of that video could not be prepared for the studio. Try another browser, or another copy of the video.",
      )
    return { kind: "audio", allowance: "sources" }
  }
  const kind = mediaKindOf(request.mime)
  if (!kind) throw new MediaError("The studio takes JPEG, PNG, WebP and GIF images, and MP4 and MOV video.")
  const limit = kind === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES
  if (request.bytes > limit) {
    throw new MediaError(
      `${kind === "image" ? "Images" : "Videos"} can be up to ${megabytes(limit)}; this one is ${megabytes(request.bytes)}.`,
    )
  }
  return { kind, allowance: "posts" }
}

export async function createUpload(db: Db, userId: string, request: UploadRequest, as: UploadAs = "post"): Promise<UploadPlan> {
  const { kind, allowance } = admit(request, as)
  const used = await storageUsed(db, userId, allowance)
  if (allowance === "sources" && used + request.bytes > SOURCE_QUOTA_BYTES) {
    throw new MediaError(
      `This would take you past the ${gigabytes(SOURCE_QUOTA_BYTES)} of video each creator can keep in the Clipper. Delete a video you have finished with and try again.`,
    )
  }
  if (allowance === "posts" && used + request.bytes > STORAGE_QUOTA_BYTES) {
    throw new MediaError(
      `This would take you past the ${megabytes(STORAGE_QUOTA_BYTES)} each creator can keep in the studio. Delete posts you no longer need and try again.`,
    )
  }

  const id = randomUUID()
  const storageKey = `media/${userId}/${id}/original.${EXTENSIONS[request.mime]}`
  const multipart = request.bytes > SINGLE_UPLOAD_MAX_BYTES
  const uploadId = multipart ? await storage.createMultipart(storageKey, request.mime) : null
  const positive = (value?: number | null) => (value && Number.isFinite(value) && value > 0 ? Math.round(value) : null)

  await db.insert(mediaAssets).values({
    id,
    userId,
    kind,
    allowance,
    storageKey,
    uploadId,
    mime: request.mime,
    bytes: request.bytes,
    originalFilename: request.filename.slice(0, 255) || `file.${EXTENSIONS[request.mime]}`,
    width: positive(request.width),
    height: positive(request.height),
    durationMs: positive(request.durationMs),
  })

  return {
    assetId: id,
    kind,
    upload: multipart
      ? { type: "multipart", partBytes: PART_BYTES, partCount: Math.ceil(request.bytes / PART_BYTES) }
      : { type: "single", url: await storage.presignPut(storageKey, request.mime, request.bytes) },
  }
}

async function ownUpload(db: Db, userId: string, assetId: string) {
  const [asset] = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, assetId), eq(mediaAssets.userId, userId), eq(mediaAssets.status, "uploading")))
  if (!asset) throw new MediaError("That upload is no longer in progress.")
  return asset
}

/** Signed addresses for some parts of a large upload. Asked for a few at a
    time, so a slow connection never holds one that has expired. */
export async function partUrls(db: Db, userId: string, assetId: string, partNumbers: number[]) {
  const asset = await ownUpload(db, userId, assetId)
  if (!asset.uploadId) throw new MediaError("That upload is not in parts.")
  const count = Math.ceil(asset.bytes / PART_BYTES)
  const wanted = [...new Set(partNumbers)].filter((part) => Number.isInteger(part) && part >= 1 && part <= count).slice(0, 20)
  return Promise.all(
    wanted.map(async (partNumber) => ({ partNumber, url: await storage.presignPart(asset.storageKey, asset.uploadId!, partNumber) })),
  )
}

/* The browser says the bytes are in. Nothing it claimed is trusted: the
   size is read back from the bucket and the type from the file's own first
   bytes. A file that is not what was promised is deleted. */
export async function completeUpload(
  db: Db,
  userId: string,
  assetId: string,
  parts?: { partNumber: number; etag: string }[],
): Promise<MediaView> {
  const asset = await ownUpload(db, userId, assetId)
  const reject = async (message: string) => {
    await storage.remove(asset.storageKey).catch(() => {})
    await db.update(mediaAssets).set({ status: "failed", uploadId: null, updatedAt: new Date() }).where(eq(mediaAssets.id, asset.id))
    throw new MediaError(message)
  }

  if (asset.uploadId) {
    if (!parts || parts.length === 0) throw new MediaError("The upload's parts are missing.")
    try {
      await storage.completeMultipart(asset.storageKey, asset.uploadId, parts)
    } catch {
      await storage.abortMultipart(asset.storageKey, asset.uploadId).catch(() => {})
      return reject("The upload did not arrive whole. Try again.")
    }
  }

  const found = await storage.head(asset.storageKey)
  if (!found) return reject("The upload did not arrive. Try again.")
  if (found.bytes !== asset.bytes) return reject("The file that arrived is not the size that was announced.")

  const opening = await storage.read(asset.storageKey, { start: 0, end: Math.min(asset.bytes, 65_536) - 1 })
  const sniffed = sniffMime(opening)
  if (!sniffed || !mimesAgree(asset.mime, sniffed)) return reject("That file is not the kind of image, video or sound its name says it is.")

  // An image carries its own size; a video's is what the browser measured.
  const measured = asset.kind === "image" ? imageSize(opening, sniffed) : null
  const [ready] = await db
    .update(mediaAssets)
    .set({
      status: "ready",
      uploadId: null,
      readyAt: new Date(),
      updatedAt: new Date(),
      ...(measured ? { width: measured.width, height: measured.height } : {}),
    })
    .where(eq(mediaAssets.id, asset.id))
    .returning()
  return toView(ready, null)
}

export type GeneratedFile = {
  bytes: Uint8Array
  mime: string
  filename: string
  /** How long a sound plays, as measured from it. */
  durationMs?: number | null
}
const generatedKindOf = (mime: string): "image" | "audio" | null =>
  (IMAGE_MIMES as readonly string[]).includes(mime) ? "image" : (AUDIO_MIMES as readonly string[]).includes(mime) ? "audio" : null

/* A file the studio made for a creator (a character's design sheet, a
   frame of a storyboard, a scene's voice-over). It never passed through a
   browser: the bytes are here, so they go to the bucket and the row is
   ready at once. A picture's size is read from the picture itself; a
   sound's length is as the caller measured it. */
export async function createGenerated(db: Db, userId: string, image: GeneratedFile): Promise<MediaAssetRow> {
  const kind = generatedKindOf(image.mime)
  if (!kind) throw new MediaError("The model answered with a kind of file the studio does not keep.")
  if (image.bytes.byteLength === 0) throw new MediaError("The model answered with an empty file.")
  if ((await storageUsed(db, userId)) + image.bytes.byteLength > STORAGE_QUOTA_BYTES) {
    throw new MediaError(
      `This would take you past the ${megabytes(STORAGE_QUOTA_BYTES)} each creator can keep in the studio. Delete what you no longer need and try again.`,
    )
  }
  const id = randomUUID()
  const storageKey = `media/${userId}/${id}/generated.${EXTENSIONS[image.mime]}`
  await storage.put(storageKey, image.bytes, image.mime)
  const measured = kind === "image" ? imageSize(image.bytes, image.mime) : null
  const [row] = await db
    .insert(mediaAssets)
    .values({
      id,
      userId,
      kind,
      source: "generated",
      status: "ready",
      storageKey,
      mime: image.mime,
      bytes: image.bytes.byteLength,
      originalFilename: image.filename.slice(0, 255) || `${kind === "image" ? "picture" : "sound"}.${EXTENSIONS[image.mime]}`,
      width: measured?.width ?? null,
      height: measured?.height ?? null,
      durationMs: kind === "audio" && image.durationMs && image.durationMs > 0 ? Math.round(image.durationMs) : null,
      readyAt: new Date(),
    })
    .returning()
  return row
}

/** How many pictures (or sounds) the studio has made for the creator since `since`. */
export async function countGeneratedSince(
  db: Pick<Db, "select">,
  userId: string,
  since: Date,
  kind: "image" | "audio" = "image",
): Promise<number> {
  const [row] = await db
    .select({ drawn: sql<number>`count(*)::int` })
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.userId, userId),
        eq(mediaAssets.source, "generated"),
        eq(mediaAssets.kind, kind),
        gt(mediaAssets.createdAt, since),
      ),
    )
  return row.drawn
}

/** The creator's ready images among `ids`, in the order given, with a link to show each. */
export async function viewAssets(db: Pick<Db, "select">, userId: string, ids: string[]): Promise<MediaView[]> {
  return Promise.all((await readyAssets(db, userId, ids)).map((row) => toView(row, null)))
}

/* Whether nothing in the studio names a file any more: no post, no
   character, no frame, no clip and no storybook. Every removal asks this
   one question, so a file two things share (a frame that is also in a
   storybook) stays until the last of them lets go of it. The Clipper's
   sources and clips name files too. A new table that names files is
   added here. */
const unused = (db: Pick<Db, "select">) => {
  const one = { one: sql`1` }
  return and(
    notExists(db.select(one).from(postMedia).where(eq(postMedia.mediaAssetId, mediaAssets.id))),
    notExists(
      db
        .select(one)
        .from(scriptCharacters)
        .where(or(eq(scriptCharacters.sheetAssetId, mediaAssets.id), sql`${mediaAssets.id} = any(${scriptCharacters.earlierSheetIds})`)),
    ),
    notExists(db.select(one).from(scriptFrames).where(eq(scriptFrames.assetId, mediaAssets.id))),
    notExists(db.select(one).from(scriptAudio).where(eq(scriptAudio.assetId, mediaAssets.id))),
    notExists(
      db
        .select(one)
        .from(storybooks)
        .where(sql`${storybooks.pictureIds} @> array[${mediaAssets.id}]`),
    ),
    notExists(
      db
        .select(one)
        .from(clipperSources)
        .where(or(eq(clipperSources.videoAssetId, mediaAssets.id), eq(clipperSources.soundAssetId, mediaAssets.id))),
    ),
    notExists(db.select(one).from(clipperClips).where(eq(clipperClips.assetId, mediaAssets.id))),
  )
}

/** Stops an upload, or removes a file nothing uses. */
export async function deleteAsset(db: Db, userId: string, assetId: string) {
  const own = and(eq(mediaAssets.id, assetId), eq(mediaAssets.userId, userId))
  const [asset] = await db.select().from(mediaAssets).where(own)
  if (!asset) return
  const [free] = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(own, unused(db)))
  if (!free) throw new MediaError("A post, a story or the Clipper is using that file. Remove it from there first.")
  await discard(db, asset)
}

/** Removes those of the given files that nothing uses any more: what a
    deleted post, story or storybook leaves behind. */
export async function discardUnused(db: Db, userId: string, assetIds: string[]) {
  if (assetIds.length === 0) return
  const left = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.userId, userId), inArray(mediaAssets.id, assetIds), unused(db)))
  for (const asset of left) await discard(db, asset)
}

/* The file first, then its row. If the bucket cannot be reached the row
   stays, and the hourly clean-up tries again once the file is a day old:
   a row without a file is harmless, a file without a row is never found. */
async function discard(db: Db, asset: MediaAssetRow) {
  if (asset.uploadId) await storage.abortMultipart(asset.storageKey, asset.uploadId).catch(() => {})
  try {
    await storage.remove(asset.storageKey)
  } catch (error) {
    console.error(`[media] could not remove ${asset.storageKey} from the bucket; the clean-up will try again:`, error)
    return
  }
  await db.delete(mediaAssets).where(eq(mediaAssets.id, asset.id))
}

export async function toView(asset: MediaAssetRow, altText: string | null): Promise<MediaView> {
  return {
    id: asset.id,
    kind: asset.kind,
    mime: asset.mime,
    bytes: asset.bytes,
    width: asset.width,
    height: asset.height,
    durationMs: asset.durationMs,
    filename: asset.originalFilename,
    url: storage.isStorageConfigured() ? await storage.presignGet(asset.storageKey) : null,
    altText,
  }
}

/** Of the ids given, the creator's own files that are ready to post, in the order given. */
export async function readyAssets(db: Pick<Db, "select">, userId: string, ids: string[]) {
  if (ids.length === 0) return []
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.userId, userId), eq(mediaAssets.status, "ready"), inArray(mediaAssets.id, ids)))
  return ids.flatMap((id) => rows.find((row) => row.id === id) ?? [])
}

const DAY_MS = 24 * 60 * 60_000

/* Housekeeping, run now and then by the worker: uploads that were started
   and abandoned, and files that nothing has used for a day (the creator
   took them off a draft, or closed the tab before saving; a story and its
   pictures were deleted). */
export async function cleanUpMedia(db: Db, now = new Date()) {
  if (!storage.isStorageConfigured()) return 0
  const cutoff = new Date(now.getTime() - DAY_MS)
  const stale = await db
    .select()
    .from(mediaAssets)
    .where(and(lt(mediaAssets.createdAt, cutoff), unused(db)))
    .limit(100)
  for (const asset of stale) await discard(db, asset)
  return stale.length
}
