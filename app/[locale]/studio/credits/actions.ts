"use server"

import { refresh } from "next/cache"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { assertUser } from "@/lib/auth"
import { askForMore, CreditError, decide, grant, setUnlimited } from "@/lib/credits"
import { MAX_GRANT, MAX_REASON_LENGTH, MAX_REPLY_LENGTH } from "@/lib/credits/rules"
import { db } from "@/lib/db"

/* What the Credits pages can change: a creator asks for more, and an
   admin answers, adds credits or lifts a limit. Each action finds out who
   is calling for itself and checks what it was sent; lib/credits.ts holds
   the rules, and is what refuses anyone who is not an admin.

   An action answers with a result, not an exception, when the person
   should read why it did not happen: a thrown error reaches the browser
   with its message removed. */

export type ActionResult = { ok: true } | { ok: false; message: string }

const id = z.uuid()
// Room over the limits: lib/credits.ts tidies them and says what is wrong in words.
const reason = z.string().max(MAX_REASON_LENGTH * 4)
const reply = z
  .string()
  .max(MAX_REPLY_LENGTH * 4)
  .optional()
const credits = z.number().int().min(-MAX_GRANT).max(MAX_GRANT)
const decision = z.union([
  z.object({ approve: z.literal(true), credits, reply }),
  z.object({ approve: z.literal(true), unlimited: z.literal(true), reply }),
  z.object({ approve: z.literal(false), reply }),
])

async function attempt(work: () => Promise<void>): Promise<ActionResult> {
  try {
    await work()
  } catch (error) {
    if (error instanceof CreditError) return { ok: false, message: error.message }
    if (error instanceof z.ZodError) return { ok: false, message: (await getTranslations("credits.actions"))("notUnderstood") }
    throw error
  }
  refresh()
  return { ok: true }
}

/** Sends the caller's request for more credits to the team. */
export async function askForMoreAction(why: string): Promise<ActionResult> {
  const user = await assertUser()
  return attempt(() => askForMore(db(), user.id, reason.parse(why)))
}

/** An admin's answer to a waiting request. */
export async function decideRequestAction(requestId: string, answer: z.input<typeof decision>): Promise<ActionResult> {
  const user = await assertUser()
  return attempt(() => decide(db(), user, id.parse(requestId), decision.parse(answer)))
}

/** An admin adds credits to a creator, or with a number below zero takes some away. */
export async function grantCreditsAction(userId: string, amount: number, note?: string): Promise<ActionResult> {
  const user = await assertUser()
  return attempt(() => grant(db(), user, id.parse(userId), credits.parse(amount), reply.parse(note)))
}

/** An admin lifts a creator's limit, or puts it back. */
export async function setUnlimitedAction(userId: string, unlimited: boolean): Promise<ActionResult> {
  const user = await assertUser()
  return attempt(() => setUnlimited(db(), user, id.parse(userId), z.boolean().parse(unlimited)))
}
