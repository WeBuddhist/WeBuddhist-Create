"use server"

import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { assertUser } from "@/lib/auth"
import {
  addClip,
  captionClip,
  ClipperError,
  keepClipFile,
  madeClip,
  moveClipEdge,
  removeClip,
  renameClip,
  shapeClip,
} from "@/lib/clipper/clips"
import { MAX_CAPTION_LENGTH, MAX_TITLE_LENGTH, SHAPES, type CaptionEdits, type ClipView, type Made } from "@/lib/clipper/rules"
import { deleteSource, renameSource } from "@/lib/clipper/sources"
import { db } from "@/lib/db"
import { createDraft, PostError, saveDraft } from "@/lib/posts"

/* What the Clipper's pages can change about a video and its clips.
   (Bringing a video, and asking for clips, are routes under
   app/api/clipper: they start work that goes on after the answer.) Each
   action finds out who is calling for itself, checks what it was sent,
   and leaves the rules to lib/clipper, which also checks that the video
   is the caller's.

   An action answers with a result, not an exception, when the creator
   should read why it did not happen: a thrown error reaches the browser
   with its message removed. An action that changes a clip answers with
   the clip as it now is, for the page to keep. */

export type ActionResult = { ok: true } | { ok: false; message: string }
export type ClipResult = { ok: true; clip: ClipView } | { ok: false; message: string }

const id = z.uuid()
// Room over the limit: lib/clipper tidies it and says what is wrong in words.
const title = z.string().max(MAX_TITLE_LENGTH * 4)

const shape = z.enum(SHAPES)
// Corrected caption lines, each by the place of its first word in the talk. A talk has a few thousand lines at most.
const edits = z
  .record(z.string().regex(/^\d{1,7}$/), z.string().max(MAX_CAPTION_LENGTH * 4))
  .refine((lines) => Object.keys(lines).length <= 2000)
const made = z.object({
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().positive(),
  shape,
  focus: z.number().min(0).max(100),
  spread: z.number().min(0).max(100).optional(),
  captions: edits.nullish(),
})

async function refused(error: unknown): Promise<{ ok: false; message: string }> {
  if (error instanceof ClipperError || error instanceof PostError) return { ok: false, message: error.message }
  if (error instanceof z.ZodError) {
    const t = await getTranslations("clipper.actions")
    return { ok: false, message: t("notUnderstood") }
  }
  throw error
}

export async function moveClipEdgeAction(clipId: string, edge: "start" | "end", direction: "earlier" | "later"): Promise<ClipResult> {
  const user = await assertUser()
  try {
    const clip = await moveClipEdge(
      db(),
      user.id,
      id.parse(clipId),
      z.enum(["start", "end"]).parse(edge),
      z.enum(["earlier", "later"]).parse(direction),
    )
    return { ok: true, clip }
  } catch (error) {
    return refused(error)
  }
}

/** Marks the sentences from `first` to `last` of the talk as a clip of the creator's own. */
export async function addClipAction(sourceId: string, first: number, last: number): Promise<ClipResult> {
  const user = await assertUser()
  try {
    const range = z.object({ first: z.number().int().min(1), last: z.number().int().min(1) }).parse({ first, last })
    return { ok: true, clip: await addClip(db(), user.id, id.parse(sourceId), range) }
  } catch (error) {
    return refused(error)
  }
}

export async function renameClipAction(clipId: string, name: string): Promise<ClipResult> {
  const user = await assertUser()
  try {
    return { ok: true, clip: await renameClip(db(), user.id, id.parse(clipId), title.parse(name)) }
  } catch (error) {
    return refused(error)
  }
}

export async function removeClipAction(clipId: string): Promise<ActionResult> {
  const user = await assertUser()
  try {
    await removeClip(db(), user.id, id.parse(clipId))
    return { ok: true }
  } catch (error) {
    return refused(error)
  }
}

export async function renameSourceAction(sourceId: string, name: string): Promise<ActionResult> {
  const user = await assertUser()
  try {
    await renameSource(db(), user.id, id.parse(sourceId), title.parse(name))
    return { ok: true }
  } catch (error) {
    return refused(error)
  }
}

/** Deletes a video with its transcript and its clips. The page that asked goes back to the list. */
export async function deleteSourceAction(sourceId: string): Promise<ActionResult> {
  const user = await assertUser()
  try {
    await deleteSource(db(), user.id, id.parse(sourceId))
    return { ok: true }
  } catch (error) {
    return refused(error)
  }
}

/** How the clip's picture is shaped: upright and cropped (which part shows, and how much of it), upright on a blurred copy of itself, or as filmed. */
export async function shapeClipAction(clipId: string, to: string, focus: number, spread: number): Promise<ClipResult> {
  const user = await assertUser()
  try {
    const kept = { shape: shape.parse(to), focus: z.number().parse(focus), spread: z.number().parse(spread) }
    return { ok: true, clip: await shapeClip(db(), user.id, id.parse(clipId), kept) }
  } catch (error) {
    return refused(error)
  }
}

/** Turns a clip's captions on or off, and keeps the lines the creator put right. */
export async function captionClipAction(clipId: string, on: boolean, lines: CaptionEdits): Promise<ClipResult> {
  const user = await assertUser()
  try {
    return { ok: true, clip: await captionClip(db(), user.id, id.parse(clipId), { on: z.boolean().parse(on), edits: edits.parse(lines) }) }
  } catch (error) {
    return refused(error)
  }
}

/** The browser made the clip and its file has arrived (app/api/clipper/clips/[clipId]/file): the clip is made. */
export async function keepClipFileAction(clipId: string, assetId: string, from: Made): Promise<ClipResult> {
  const user = await assertUser()
  try {
    return { ok: true, clip: await keepClipFile(db(), user.id, id.parse(clipId), id.parse(assetId), made.parse(from)) }
  } catch (error) {
    return refused(error)
  }
}

/* "Post this clip": a new draft in Publish with the clip's video on it and
   its title as the words, for the creator to finish there. Answers with
   the draft, and the page goes to it. */
export async function postClipAction(clipId: string): Promise<{ ok: true; postId: string } | { ok: false; message: string }> {
  const user = await assertUser()
  try {
    const clip = await madeClip(db(), user.id, id.parse(clipId))
    const postId = await createDraft(db(), user.id)
    await saveDraft(db(), user.id, postId, {
      body: clip.title,
      accountIds: [],
      media: [{ id: clip.assetId, altText: null }],
      overrides: {},
      options: {},
    })
    return { ok: true, postId }
  } catch (error) {
    return refused(error)
  }
}
