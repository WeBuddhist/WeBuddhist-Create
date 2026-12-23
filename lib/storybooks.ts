import "server-only"
import { and, count, desc, eq, sql } from "drizzle-orm"

import { charge, refundQuietly } from "@/lib/credits"
import type { Db } from "@/lib/db"
import { scriptCharacters, scripts, storybooks, users, type StorybookRow } from "@/lib/db/schema"
import type { FrameJob } from "@/lib/frames"
import { framesOf } from "@/lib/frames"
import * as media from "@/lib/media"
import type { MediaView } from "@/lib/media-rules"
import { DRAW_TIMEOUT_MS, isFormat, MAX_IMAGES_PER_DAY, MAX_REFERENCE_SHEETS, scenes } from "@/lib/script/rules"
import { bookFrom, bookSchema, MAX_COVER_NOTES, picturesIn, unpicturedScenes, type Book, type CoverDrawing } from "@/lib/storybook/rules"
import { readingsOf, type Reading } from "@/lib/voice"

/* A creator's storybooks. Every write of the `storybooks` table is here,
   and every function touches only the asking user's rows.

   A book is made from a finished storyboard and is a copy of it: the words
   are in the book, and the pictures are the frames as they were, which
   stay in the bucket for as long as a book names them (lib/media.ts,
   `unused`), whatever becomes of the script.

   The editor saves the whole book each time, naming the revision it began
   from. A save from an older revision is refused, so a book open in two
   tabs is never quietly overwritten by the older one.

   A cover can be drawn for a book in a run of its own (app/api/storybooks/
   [bookId]/cover): `startCover`, then `finishCover` or `failCover`, each a
   compare-and-set on `drawing`, as a frame's are. The new picture joins
   the book's pictures; putting it on the cover is the editor's doing. */

/** A refusal the creator should read, as opposed to a bug. */
export class StorybookError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "StorybookError"
  }
}

const DAY_MS = 24 * 60 * 60_000
const GONE = "That storybook is not here any more."
const MAX_BOOKS = 200

const own = (userId: string, id: string) => and(eq(storybooks.id, id), eq(storybooks.userId, userId))

/** A drawing that never reported back reads as failed (DRAW_TIMEOUT_MS). */
const coverStatusOf = (row: Pick<StorybookRow, "coverStatus" | "coverAskedAt">, now: Date): CoverDrawing =>
  row.coverStatus === "drawing" && (!row.coverAskedAt || now.getTime() - row.coverAskedAt.getTime() > DRAW_TIMEOUT_MS)
    ? "failed"
    : row.coverStatus

/** "Scene 3 has", "Scenes 2, 3 and 5 have". */
const naming = (list: number[]) =>
  list.length === 1 ? `Scene ${list[0]} has` : `Scenes ${list.slice(0, -1).join(", ")} and ${list[list.length - 1]} have`

/** Makes a book of the creator's own finished storyboard, and returns its id. Every scene must have its picture. */
export async function createStorybook(db: Db, userId: string, scriptId: string, now = new Date()): Promise<string> {
  const [found] = await db
    .select({ script: scripts, author: users.name })
    .from(scripts)
    .innerJoin(users, eq(users.id, scripts.userId))
    .where(and(eq(scripts.id, scriptId), eq(scripts.userId, userId)))
    .limit(1)
  if (!found || found.script.status !== "ready") throw new StorybookError("That script is not here any more, or it was never finished.")
  const { script } = found
  const [made] = await db.select({ count: count() }).from(storybooks).where(eq(storybooks.userId, userId))
  if (made.count >= MAX_BOOKS)
    throw new StorybookError(`You have ${MAX_BOOKS} storybooks, which is the most the studio keeps. Delete one first.`)

  const list = scenes(script.body)
  if (list.length === 0) throw new StorybookError("The script has no scenes to make a storybook from.")
  const frames = await framesOf(db, script, now)
  const missing = unpicturedScenes(list.length, frames)
  if (missing.length > 0) throw new StorybookError(`${naming(missing)} no finished picture yet. Draw every scene first.`)
  // The newest picture of each scene: the frames come newest first.
  const pictures = list.map(
    (scene) => frames.find((frame) => frame.sceneIndex === scene.index && frame.status === "drawn" && frame.picture)!.picture!.id,
  )

  const book = bookFrom(
    {
      title: script.title,
      body: script.body,
      language: script.language,
      format: isFormat(script.format) ? script.format : "16:9",
      author: found.author?.trim() ?? "",
      sources: script.sources,
    },
    pictures,
  )
  const [row] = await db
    .insert(storybooks)
    .values({ userId, scriptId, book, pictureIds: [...new Set(pictures)], createdAt: now, updatedAt: now })
    .returning({ id: storybooks.id })
  return row.id
}

export type StorybookView = {
  id: string
  book: Book
  revision: number
  /** Every picture the book can show, in the order they came, each with a link good for an hour. */
  pictures: MediaView[]
  /** The story's voice-over, the newest clip first. A page is read by the one that has its words (readingFor). */
  readings: Reading[]
  coverStatus: CoverDrawing
  coverError: string | null
  /** The story it was made from, while that exists. */
  scriptId: string | null
  /** When the links were made. */
  signedAt: string
}

/** One of the creator's own storybooks. */
export async function getStorybook(db: Db, userId: string, id: string, now = new Date()): Promise<StorybookView | null> {
  const [row] = await db.select().from(storybooks).where(own(userId, id)).limit(1)
  if (!row) return null
  const coverStatus = coverStatusOf(row, now)
  return {
    id: row.id,
    book: bookSchema.parse(row.book),
    revision: row.revision,
    pictures: await media.viewAssets(db, userId, row.pictureIds),
    readings: row.scriptId ? await readingsOf(db, userId, row.scriptId) : [],
    coverStatus,
    coverError: coverStatus === "failed" ? (row.coverError ?? "The drawing was interrupted before it finished. Try again.") : null,
    scriptId: row.scriptId,
    signedAt: now.toISOString(),
  }
}

/** A storybook as a card of a list: enough to show its cover. */
export type StorybookCard = {
  id: string
  title: string
  book: Pick<Book, "cover" | "style" | "format" | "language">
  openings: number
  cover: MediaView | null
  at: string
}

/** The creator's storybooks, the last changed first. */
export async function listStorybooks(db: Db, userId: string): Promise<StorybookCard[]> {
  const rows = await db.select().from(storybooks).where(eq(storybooks.userId, userId)).orderBy(desc(storybooks.updatedAt)).limit(MAX_BOOKS)
  const covers = new Map(
    (
      await media.viewAssets(
        db,
        userId,
        rows.flatMap((row) => row.book.cover.pictureId ?? []),
      )
    ).map((view) => [view.id, view]),
  )
  return rows.map(({ id, book: kept, updatedAt }) => {
    const book = bookSchema.parse(kept)
    return {
      id,
      title: book.cover.title.trim() || "Untitled storybook",
      book: { cover: book.cover, style: book.style, format: book.format, language: book.language },
      openings: book.openings.length,
      cover: (book.cover.pictureId && covers.get(book.cover.pictureId)) || null,
      at: updatedAt.toISOString(),
    }
  })
}

/** The storybooks made from one script, the newest first. */
export async function storybooksOf(db: Db, userId: string, scriptId: string): Promise<{ id: string; title: string }[]> {
  const rows = await db
    .select({ id: storybooks.id, title: sql<string>`${storybooks.book}->'cover'->>'title'` })
    .from(storybooks)
    .where(and(eq(storybooks.userId, userId), eq(storybooks.scriptId, scriptId)))
    .orderBy(desc(storybooks.createdAt))
  return rows.map((row) => ({ id: row.id, title: row.title?.trim() || "Untitled storybook" }))
}

/** Saves the book as the editor has it, over the revision it began from. Returns the new revision. */
export async function saveStorybook(db: Db, userId: string, id: string, revision: number, input: Book, now = new Date()): Promise<number> {
  const book = bookSchema.parse(input)
  const [row] = await db
    .select({ revision: storybooks.revision, pictureIds: storybooks.pictureIds })
    .from(storybooks)
    .where(own(userId, id))
    .limit(1)
  if (!row) throw new StorybookError(GONE)
  if (picturesIn(book).some((picture) => !row.pictureIds.includes(picture)))
    throw new StorybookError("One of those pictures is not in this storybook. Reload the page.")
  const [saved] = await db
    .update(storybooks)
    .set({ book, revision: revision + 1, updatedAt: now })
    .where(and(own(userId, id), eq(storybooks.revision, revision)))
    .returning({ revision: storybooks.revision })
  if (!saved) throw new StorybookError("This storybook was changed in another tab. Reload the page to go on from there.")
  return saved.revision
}

/** Deletes a storybook, and the pictures nothing else uses. The script it came from stays as it is. */
export async function deleteStorybook(db: Db, userId: string, id: string) {
  const [removed] = await db.delete(storybooks).where(own(userId, id)).returning({ pictureIds: storybooks.pictureIds })
  if (removed) await media.discardUnused(db, userId, removed.pictureIds)
}

/* ---------- a new cover ---------- */

export type CoverJob = Omit<FrameJob, "frameId">

/* Begins drawing a picture for the cover, in the look of the story the
   book was made from, with the cast's sheets. `notes` is what the creator
   wants on it; without any, it shows the main character in the story's
   setting. Returns what the agents need. */
export async function startCover(db: Db, userId: string, id: string, notes: string, now = new Date()): Promise<CoverJob> {
  const [row] = await db.select().from(storybooks).where(own(userId, id)).limit(1)
  if (!row) throw new StorybookError(GONE)
  if (coverStatusOf(row, now) === "drawing") throw new StorybookError("A cover is being drawn. Wait for that one.")
  const [script] = row.scriptId
    ? await db
        .select()
        .from(scripts)
        .where(and(eq(scripts.id, row.scriptId), eq(scripts.userId, userId)))
        .limit(1)
    : []
  if (!script?.style || !script.palette)
    throw new StorybookError(
      "The story this book was made from is gone, and a new cover is drawn in its look. Choose one of the book's pictures instead.",
    )
  if ((await media.countGeneratedSince(db, userId, new Date(now.getTime() - DAY_MS))) >= MAX_IMAGES_PER_DAY)
    throw new StorybookError(
      `You have drawn ${MAX_IMAGES_PER_DAY} pictures in the last day, which is the most the studio can draw for one creator. Try again tomorrow.`,
    )

  await db.transaction(async (tx) => {
    const started = await tx
      .update(storybooks)
      .set({ coverStatus: "drawing", coverAskedAt: now, coverError: null })
      .where(
        and(
          own(userId, id),
          eq(storybooks.coverStatus, row.coverStatus),
          sql`${storybooks.coverAskedAt} is not distinct from ${row.coverAskedAt}`,
        ),
      )
      .returning({ id: storybooks.id })
    if (started.length === 0) throw new StorybookError("A cover is being drawn. Wait for that one.")
    // The picture's credits are taken as the book is marked, and come back if it cannot be drawn (failCover).
    await charge(tx, userId, [{ what: "cover", ref: id }], now)
  })

  const members = await db.select().from(scriptCharacters).where(eq(scriptCharacters.scriptId, script.id)).orderBy(scriptCharacters.sort)
  const sheets = new Map(
    (
      await media.readyAssets(
        db,
        userId,
        members.flatMap((member) => member.sheetAssetId ?? []),
      )
    ).map((asset) => [asset.id, asset.storageKey]),
  )
  const asked = notes.trim().slice(0, MAX_COVER_NOTES)
  const brief = script.brief
  const subject = asked || [brief?.character, brief?.setting].filter(Boolean).join(" ") || scenes(script.body)[0]?.visual || script.title
  return {
    scene: {
      index: 1,
      visual: `The picture for the cover of the storybook. ${subject} One clear subject, in the lower two thirds, with calm, open space above it. The picture runs to every edge of the frame, with no border, no shaped edge and no bare paper around it.`,
      narration: brief?.meaning ?? script.title,
      audio: null,
      text: null,
      words: null,
      seconds: null,
      startSeconds: null,
      endSeconds: null,
      measured: false,
    },
    // A cover is one page. Half of a wide opening is nearly square, so it is drawn square.
    look: { style: script.style, palette: script.palette, format: row.book.format === "16:9" ? "1:1" : row.book.format },
    // The characters first: a cover is of someone.
    cast: [...members]
      .sort((a, b) => Number(b.role === "character") - Number(a.role === "character"))
      .slice(0, MAX_REFERENCE_SHEETS)
      .map((member) => ({
        name: member.name,
        role: member.role,
        description: member.description,
        features: member.features,
        sheetKey: (member.sheetAssetId && sheets.get(member.sheetAssetId)) || null,
      })),
  }
}

/** Keeps the picture among the book's. False when the book was not waiting for one. */
export async function finishCover(db: Db, userId: string, id: string, picture: media.GeneratedFile): Promise<boolean> {
  const waiting = and(own(userId, id), eq(storybooks.coverStatus, "drawing"))
  const [row] = await db.select({ id: storybooks.id }).from(storybooks).where(waiting).limit(1)
  if (!row) return false
  const asset = await media.createGenerated(db, userId, picture)
  const updated = await db
    .update(storybooks)
    .set({ coverStatus: "drawn", coverError: null, pictureIds: sql`array_append(${storybooks.pictureIds}, ${asset.id}::uuid)` })
    .where(waiting)
    .returning({ id: storybooks.id })
  if (updated.length > 0) return true
  await media.discardUnused(db, userId, [asset.id])
  return false
}

/** Records why there is no picture. */
export async function failCover(db: Db, userId: string, id: string, message: string) {
  const failed = await db
    .update(storybooks)
    .set({ coverStatus: "failed", coverError: message })
    .where(and(own(userId, id), eq(storybooks.coverStatus, "drawing")))
    .returning({ id: storybooks.id })
  if (failed.length > 0) await refundQuietly(db, id)
}
