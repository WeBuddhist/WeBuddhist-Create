"use server"

import { refresh } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"

import { assertUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { bookSchema, type Book } from "@/lib/storybook/rules"
import { createStorybook, deleteStorybook, saveStorybook, StorybookError } from "@/lib/storybooks"
import type { ActionResult } from "@/app/studio/script/actions"

/* What the pages can do with a storybook. (Drawing a cover answers before
   it is done, so it is a route: app/api/storybooks/[bookId]/cover.) Each
   action finds out who is calling for itself and leaves the rules to
   lib/storybooks.ts. A refusal the creator should read is an answer, not
   an exception, whose message would not reach the browser. */

const id = z.uuid()

const refusal = (error: unknown): { ok: false; message: string } => {
  if (error instanceof StorybookError) return { ok: false, message: error.message }
  if (error instanceof z.ZodError) return { ok: false, message: "That request was not understood. Reload the page and try again." }
  throw error
}

/** Makes a storybook of a finished storyboard, and opens it. */
export async function createStorybookAction(scriptId: string): Promise<ActionResult> {
  const user = await assertUser()
  let bookId: string
  try {
    bookId = await createStorybook(db(), user.id, id.parse(scriptId))
  } catch (error) {
    return refusal(error)
  }
  redirect(`/studio/script/storybooks/${bookId}`)
}

export type SaveResult = { ok: true; revision: number } | { ok: false; message: string }

/* Saves the book as the editor has it. The page is not refreshed: the
   editor holds the newest copy, and would be typed over by an older one. */
export async function saveStorybookAction(bookId: string, revision: number, book: Book): Promise<SaveResult> {
  const user = await assertUser()
  try {
    return {
      ok: true,
      revision: await saveStorybook(db(), user.id, id.parse(bookId), z.number().int().min(1).parse(revision), bookSchema.parse(book)),
    }
  } catch (error) {
    return refusal(error)
  }
}

export async function deleteStorybookAction(bookId: string): Promise<ActionResult> {
  const user = await assertUser()
  try {
    await deleteStorybook(db(), user.id, id.parse(bookId))
  } catch (error) {
    return refusal(error)
  }
  refresh()
  redirect("/studio/script/storybooks")
}
