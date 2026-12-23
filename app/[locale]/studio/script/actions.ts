"use server"

import { refresh } from "next/cache"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { redirectTo } from "@/i18n/server"
import { assertUser } from "@/lib/auth"
import { addCharacter, CastError, removeCharacter, saveCharacter } from "@/lib/cast"
import { db } from "@/lib/db"
import { FrameError, removeFrame } from "@/lib/frames"
import { removeClip, VoiceError } from "@/lib/voice"
import { FORMATS, MAX_CHARACTER_TEXT_LENGTH, MAX_PALETTE_LENGTH, MAX_STYLE_LENGTH } from "@/lib/script/rules"
import {
  chooseVoice,
  approveLook,
  copyScript,
  deleteScript,
  reopenLook,
  saveLook,
  saveScript,
  ScriptError,
  shareScript,
  unshareScript,
} from "@/lib/scripts"

/* What the Script pages can change about a script that exists. (Writing a
   new script is not an action: it answers as it goes, so it is a route,
   app/api/scripts/generate/route.ts; so are proposing the look and drawing
   a sheet, under app/api/scripts/[scriptId]/.) Each action finds out who
   is calling for itself, checks what it was sent, and leaves the rules to
   lib/scripts.ts and lib/cast.ts, which also check that the script is the
   caller's.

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
// Room over the limits, so that lib/scripts.ts and lib/cast.ts say what is wrong in words.
const look = z.object({
  style: z.string().max(MAX_STYLE_LENGTH * 2),
  palette: z.string().max(MAX_PALETTE_LENGTH * 2),
  format: z.enum(FORMATS).optional(),
})
const member = z.object({
  name: z.string().max(1_000),
  role: z.enum(["character", "prop", "place"]),
  description: z.string().max(MAX_CHARACTER_TEXT_LENGTH * 2),
  features: z.string().max(MAX_CHARACTER_TEXT_LENGTH * 2),
})

async function attempt(work: () => Promise<void>): Promise<ActionResult> {
  try {
    await work()
    return { ok: true }
  } catch (error) {
    if (error instanceof ScriptError || error instanceof CastError || error instanceof FrameError || error instanceof VoiceError)
      return { ok: false, message: error.message }
    if (error instanceof z.ZodError) {
      const t = await getTranslations("script.actions")
      return { ok: false, message: t("notUnderstood") }
    }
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
  if (result.ok) return redirectTo("/studio/script/scripts")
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
  if (result.ok) return redirectTo(`/studio/script/${copy}`)
  return result
}

/* ---------- the look and the cast ---------- */

export async function saveLookAction(scriptId: string, input: z.input<typeof look>): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => saveLook(db(), user.id, id.parse(scriptId), look.parse(input)))
  if (result.ok) refresh()
  return result
}

/** Fixes the look, so that the sheets can be drawn in it. */
export async function approveLookAction(scriptId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => approveLook(db(), user.id, id.parse(scriptId)))
  if (result.ok) refresh()
  return result
}

/** Opens the look again, while nothing has been drawn in it. */
export async function reopenLookAction(scriptId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => reopenLook(db(), user.id, id.parse(scriptId)))
  if (result.ok) refresh()
  return result
}

export async function addCharacterAction(scriptId: string, input: z.input<typeof member>): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(async () => {
    await addCharacter(db(), user.id, id.parse(scriptId), member.parse(input))
  })
  if (result.ok) refresh()
  return result
}

export async function saveCharacterAction(scriptId: string, characterId: string, input: z.input<typeof member>): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => saveCharacter(db(), user.id, id.parse(scriptId), id.parse(characterId), member.parse(input)))
  if (result.ok) refresh()
  return result
}

export async function removeCharacterAction(scriptId: string, characterId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => removeCharacter(db(), user.id, id.parse(scriptId), id.parse(characterId)))
  if (result.ok) refresh()
  return result
}

/* ---------- the storyboard ---------- */

/** Takes a frame out of the storyboard, picture and all. */
export async function removeFrameAction(scriptId: string, frameId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => removeFrame(db(), user.id, id.parse(scriptId), id.parse(frameId)))
  if (result.ok) refresh()
  return result
}

/* ---------- the voice-over ---------- */

/** Chooses the voice the story is read in from now on. */
export async function chooseVoiceAction(scriptId: string, voice: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => chooseVoice(db(), user.id, id.parse(scriptId), z.string().max(40).parse(voice)))
  if (result.ok) refresh()
  return result
}

/** Takes a clip out of the voice-over, sound and all. */
export async function removeClipAction(scriptId: string, clipId: string): Promise<ActionResult> {
  const user = await assertUser()
  const result = await attempt(() => removeClip(db(), user.id, id.parse(scriptId), id.parse(clipId)))
  if (result.ok) refresh()
  return result
}
