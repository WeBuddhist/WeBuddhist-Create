"use server"

import { refresh } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"

import { assertUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { copyScript, deleteScript, saveScript, ScriptError, shareScript, unshareScript } from "@/lib/scripts"

/* What the Script pages can change about a script that exists. (Writing a
   new script is not an action: it answers as it goes, so it is a route,
   app/api/scripts/generate/route.ts.) Each action finds out who is calling
   for itself, checks what it was sent, and leaves the rules to
   lib/scripts.ts, which also checks that the script is the caller's.

   None of these refreshes the Write page: its thread lives in the browser
   only, and a refresh would begin it again. The page keeps what an action
   answered.

   An action answers with a result, not an exception, when the creator
   should read why it did not happen: a thrown error reaches the browser
   with its message removed. */

export type ActionResult = { ok: true } | { ok: false; message: string }

const id = z.uuid()
const edits = z.object({ title: z.string().max(1_000), body: z.string().max(200_000) })
// Far more than a script may carry: lib/scripts.ts tidies them and says what is wrong in words.
const tags = z.array(z.string().max(200)).max(50)

async function attempt(work: () => Promise<void>): Promise<ActionResult> {
  try {
    await work()
    return { ok: true }
  } catch (error) {
    if (error instanceof ScriptError) return { ok: false, message: error.message }
    if (error instanceof z.ZodError) return { ok: false, message: "That request was not understood. Reload the page and try again." }
    throw error
  }
}

export async function saveScriptAction(scriptId: string, input: z.input<typeof edits>): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => saveScript(db(), user.id, id.parse(scriptId), edits.parse(input)))
  if (result.ok) refresh()
  return result
}

export async function deleteScriptAction(scriptId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => deleteScript(db(), user.id, id.parse(scriptId)))
  if (result.ok) redirect("/studio/script/scripts")
  return result
}

/** Puts the creator's finished script in the directory under `tags`, or changes the tags of one already there. */
export async function shareScriptAction(scriptId: string, input: string[]): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => shareScript(db(), user.id, id.parse(scriptId), tags.parse(input)))
  if (result.ok) refresh()
  return result
}

export async function unshareScriptAction(scriptId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => unshareScript(db(), user.id, id.parse(scriptId)))
  if (result.ok) refresh()
  return result
}

/** Makes the creator a private copy of a shared script and takes them to it. */
export async function copyScriptAction(scriptId: string): Promise<ActionResult> {
  const user = await assertUser()
  let copy = ""
  const result = await attempt(async () => {
    copy = await copyScript(db(), user.id, id.parse(scriptId))
  })
  if (result.ok) redirect(`/studio/script/${copy}`)
  return result
}
