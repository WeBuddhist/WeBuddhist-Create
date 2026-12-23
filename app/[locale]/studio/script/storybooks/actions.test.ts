import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { bookFrom, type Book } from "@/lib/storybook/rules"
import { StorybookError } from "@/lib/storybooks"

import { createStorybookAction, deleteStorybookAction, saveStorybookAction } from "./actions"

/* The actions from the outside: who may call them, what they pass on, and
   what they answer. The rules are lib/storybooks.ts's, tested there. */

let caller: CurrentUser | null
class Redirected extends Error {}
const store = vi.hoisted(() => ({ createStorybook: vi.fn(), saveStorybook: vi.fn(), deleteStorybook: vi.fn() }))

vi.mock("@/lib/auth", () => ({
  assertUser: async () => {
    if (!caller) throw new Error("UNAUTHENTICATED")
    return caller
  },
}))
vi.mock("next/cache", () => ({ refresh: vi.fn() }))
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirected(to)
  },
}))
vi.mock("@/lib/storybooks", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/storybooks")>()), ...store }))

const id = "0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10"
const book: Book = bookFrom({ title: "The fox", body: "It waited.", language: "en", format: "16:9", author: "", sources: [] }, [id])

beforeEach(() => {
  for (const mock of Object.values(store)) mock.mockReset()
  caller = { id: "u1", email: "tenzin@example.com", name: "Tenzin", picture: null, timezone: null }
})
afterAll(() => db().$client.end())

describe("the storybook actions", () => {
  it("are for someone signed in", async () => {
    caller = null
    await expect(createStorybookAction(id)).rejects.toThrow("UNAUTHENTICATED")
    await expect(saveStorybookAction(id, 1, book)).rejects.toThrow("UNAUTHENTICATED")
    await expect(deleteStorybookAction(id)).rejects.toThrow("UNAUTHENTICATED")
  })

  it("open a book once it is made, and say why one was not", async () => {
    store.createStorybook.mockResolvedValueOnce("b1")
    await expect(createStorybookAction(id)).rejects.toThrow(new Redirected("/studio/script/storybooks/b1"))
    store.createStorybook.mockRejectedValueOnce(new StorybookError("Scene 2 has no finished picture yet."))
    expect(await createStorybookAction(id)).toEqual({ ok: false, message: "Scene 2 has no finished picture yet." })
  })

  it("save a book for the caller, and refuse what is not one before it is kept", async () => {
    store.saveStorybook.mockResolvedValueOnce(5)
    expect(await saveStorybookAction(id, 4, book)).toEqual({ ok: true, revision: 5 })
    expect(store.saveStorybook).toHaveBeenCalledWith(expect.anything(), "u1", id, 4, book)
    const broken = { ...book, style: { ...book.style, paper: "red" } }
    expect(await saveStorybookAction(id, 5, broken)).toMatchObject({ ok: false, message: expect.stringContaining("not understood") })
    expect(store.saveStorybook).toHaveBeenCalledTimes(1)
  })

  it("go to the list once a book is deleted", async () => {
    await expect(deleteStorybookAction(id)).rejects.toThrow(new Redirected("/studio/script/storybooks"))
    expect(store.deleteStorybook).toHaveBeenCalledWith(expect.anything(), "u1", id)
  })
})
