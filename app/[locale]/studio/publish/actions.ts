"use server"

import { refresh } from "next/cache"
import { after } from "next/server"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { redirectTo } from "@/i18n/server"
import { assertUser } from "@/lib/auth"
import { db } from "@/lib/db"
import {
  createDraft,
  deletePost,
  markTargetPublished,
  PostError,
  publishNow,
  reschedulePost,
  retryTarget,
  saveDraft,
  schedulePost,
  unschedulePost,
} from "@/lib/posts"
import { isWorkerOn, tick } from "@/lib/publish/ticker"
import { setTimezone } from "@/lib/users"

/* Everything the publisher's pages can change about a post. Each action
   finds out who is calling for itself (the proxy only gates pages), checks
   what it was sent, and leaves the rules to lib/posts.ts, which also checks
   that the post belongs to the caller.

   An action answers with a result, not an exception, when the creator
   should read why it did not happen: a thrown error reaches the browser
   with its message removed. */

export type ActionResult = { ok: true } | { ok: false; message: string }

const id = z.uuid()
const draft = z.object({
  body: z.string().max(20_000),
  accountIds: z.array(z.uuid()).max(50),
  media: z.array(z.object({ id: z.uuid(), altText: z.string().max(2000).nullable() })).max(20),
  // Both keyed by network id.
  overrides: z.record(z.string().max(40), z.string().max(20_000)),
  options: z.record(z.string().max(40), z.record(z.string().max(40), z.union([z.string().max(500), z.boolean(), z.number()]))),
})
const when = z.object({
  at: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  // An IANA zone as the browser reports it, e.g. "Asia/Kolkata".
  timezone: z
    .string()
    .max(64)
    .regex(/^[A-Za-z0-9_+\-/]+$/)
    .nullable(),
})

export type DraftPayload = z.input<typeof draft>
export type WhenPayload = z.input<typeof when>

async function attempt(work: () => Promise<void>): Promise<ActionResult> {
  try {
    await work()
    return { ok: true }
  } catch (error) {
    if (error instanceof PostError) return { ok: false, message: error.message }
    if (error instanceof z.ZodError) return { ok: false, message: (await getTranslations("publish.actions"))("notUnderstood") }
    throw error
  }
}

/* The worker's clock will get to a new target within a few seconds; this
   saves the wait. It only runs where the worker itself runs, for the same
   reason the clock does (lib/publish/ticker.ts). */
function nudgeWorker() {
  if (isWorkerOn()) after(tick)
}

/** A new, empty draft, for the blank composer to save into. It asks for one
    only once there is something to keep, so opening the composer and
    leaving it empty leaves nothing behind. */
export async function startDraftAction(): Promise<string> {
  const user = await assertUser()
  return createDraft(db(), user.id)
}

/* After a post is sent or scheduled, its page shows how that went in place
   of the composer. A draft opened at its own address is already there and
   only needs reading again. One begun in the blank composer is still at
   the composer's address, so it is taken to its own. */
async function showProgress(postId: string, begunHere: boolean) {
  if (begunHere) return redirectTo(`/studio/publish/${postId}`)
  refresh()
}

export async function saveDraftAction(postId: string, input: DraftPayload): Promise<ActionResult> {
  const user = await assertUser()
  return attempt(() => saveDraft(db(), user.id, id.parse(postId), draft.parse(input)))
}

/** `begunHere` is true when the post was begun in the blank composer (see showProgress). */
export async function publishNowAction(postId: string, input: DraftPayload, begunHere = false): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => publishNow(db(), user.id, id.parse(postId), draft.parse(input)))
  if (result.ok) {
    nudgeWorker()
    await showProgress(postId, begunHere === true)
  }
  return result
}

export async function schedulePostAction(postId: string, input: DraftPayload, time: WhenPayload, begunHere = false): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(async () => {
    const parsed = when.parse(time)
    await schedulePost(db(), user.id, id.parse(postId), draft.parse(input), parsed)
    // Remembered, so times can be shown in the creator's zone before the browser says.
    if (parsed.timezone && parsed.timezone !== user.timezone) await setTimezone(db(), user.id, parsed.timezone)
  })
  if (result.ok) await showProgress(postId, begunHere === true)
  return result
}

export async function reschedulePostAction(postId: string, time: WhenPayload): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => reschedulePost(db(), user.id, id.parse(postId), when.parse(time)))
  if (result.ok) refresh()
  return result
}

/** Back to a draft, to edit or to drop. */
export async function unschedulePostAction(postId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => unschedulePost(db(), user.id, id.parse(postId)))
  if (result.ok) refresh()
  return result
}

export async function retryTargetAction(targetId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => retryTarget(db(), user.id, id.parse(targetId)))
  if (result.ok) {
    nudgeWorker()
    refresh()
  }
  return result
}

export async function markTargetPublishedAction(targetId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => markTargetPublished(db(), user.id, id.parse(targetId)))
  if (result.ok) refresh()
  return result
}

export async function deletePostAction(postId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => deletePost(db(), user.id, id.parse(postId)))
  // Back to the gallery, where the post no longer is.
  if (result.ok) return redirectTo("/studio/publish/gallery")
  return result
}
