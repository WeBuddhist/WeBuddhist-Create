import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { finishScript, getScript, listDirectory, startScript } from "@/lib/scripts"
import { findOrCreateUser } from "@/lib/users"

import { copyScriptAction, deleteScriptAction, saveScriptAction, shareScriptAction, unshareScriptAction } from "./actions"

/* The actions from the outside: who may call them, what they refuse in
   words, and where they send the creator. The rules themselves are
   lib/scripts.ts's, tested there. */

let caller: CurrentUser | null
/** Where an action sent the creator. Next's redirect() ends the action by throwing; so does this one. */
class Redirected extends Error {}
const refresh = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth", () => ({
  assertUser: async () => {
    if (!caller) throw new Error("UNAUTHENTICATED")
    return caller
  },
}))
vi.mock("next/cache", () => ({ refresh }))
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirected(to)
  },
}))

let tenzin: CurrentUser
let pema: CurrentUser

async function creator(uid: string, name: string): Promise<CurrentUser> {
  const user = await findOrCreateUser(db(), { uid, email: `${uid}@example.com`, name, picture: null })
  return { id: user.id, email: user.email, name: user.name, picture: null, timezone: null }
}

/** A finished script of `owner`'s. */
async function ready(owner: CurrentUser) {
  const id = await startScript(db(), owner.id, { prompt: "a script on anger", durationSeconds: 120 })
  await finishScript(db(), id, {
    title: "Putting anger down",
    body: "Anger burns the one who holds it.",
    language: "en",
    sources: [],
    tags: ["anger"],
    review: null,
    model: "test:model",
    usage: { inputTokens: 10, outputTokens: 10 },
  })
  return id
}

const redirected = (work: Promise<unknown>) =>
  work.then(
    () => null,
    (thrown) => (thrown instanceof Redirected ? thrown.message : Promise.reject(thrown)),
  )

beforeEach(async () => {
  await db().delete(users)
  tenzin = await creator("uid-tenzin", "Tenzin")
  pema = await creator("uid-pema", "Pema")
  caller = tenzin
  refresh.mockClear()
})
afterAll(async () => {
  await db().$client.end()
})

describe("the Script pages' actions", () => {
  it("do nothing for a caller who is not signed in", async () => {
    const id = await ready(tenzin)
    caller = null
    await expect(saveScriptAction(id, { title: "Mine now", body: "x" })).rejects.toThrow("UNAUTHENTICATED")
    await expect(deleteScriptAction(id)).rejects.toThrow("UNAUTHENTICATED")
    await expect(shareScriptAction(id, ["anger"])).rejects.toThrow("UNAUTHENTICATED")
    await expect(unshareScriptAction(id)).rejects.toThrow("UNAUTHENTICATED")
    await expect(copyScriptAction(id)).rejects.toThrow("UNAUTHENTICATED")
    expect(await getScript(db(), tenzin.id, id)).toMatchObject({ title: "Putting anger down", shared: false })
  })

  it("save a creator's edits and show the page again", async () => {
    const id = await ready(tenzin)
    expect(await saveScriptAction(id, { title: "Setting anger down", body: "Anger burns." })).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalledOnce()
    expect(await getScript(db(), tenzin.id, id)).toMatchObject({ title: "Setting anger down", body: "Anger burns." })
  })

  it("say in words why an edit was not saved", async () => {
    const id = await ready(tenzin)
    expect(await saveScriptAction(id, { title: " ", body: "Anger burns." })).toEqual({ ok: false, message: "Give the script a title." })
    expect(refresh).not.toHaveBeenCalled()
  })

  it("refuse what is not a script's id or not the right shape, without reaching the database", async () => {
    const refused = { ok: false, message: expect.stringContaining("not understood") }
    expect(await saveScriptAction("not-an-id", { title: "A", body: "B" })).toEqual(refused)
    expect(await shareScriptAction("' or 1=1 --", ["anger"])).toEqual(refused)
    const id = await ready(tenzin)
    expect(await shareScriptAction(id, "anger" as unknown as string[])).toEqual(refused)
    expect(await saveScriptAction(id, { title: "A" } as { title: string; body: string })).toEqual(refused)
  })

  it("leave another creator's script alone", async () => {
    const id = await ready(pema)
    expect(await saveScriptAction(id, { title: "Mine now", body: "x" })).toMatchObject({ ok: false })
    expect(await shareScriptAction(id, ["anger"])).toMatchObject({ ok: false })
    expect(await redirected(deleteScriptAction(id))).toBe("/studio/script/scripts")
    expect(await getScript(db(), pema.id, id)).toMatchObject({ title: "Putting anger down", shared: false })
  })

  it("share a script under its tags, change them, and stop sharing it", async () => {
    const id = await ready(tenzin)
    expect(await shareScriptAction(id, [])).toEqual({ ok: false, message: "Add at least one tag, so the script can be found." })
    expect(await shareScriptAction(id, ["Anger", "#patience"])).toEqual({ ok: true })
    expect(await getScript(db(), pema.id, id)).toMatchObject({ shared: true, tags: ["anger", "patience"], mine: false, prompt: null })

    expect(await shareScriptAction(id, ["forbearance"])).toEqual({ ok: true })
    expect((await listDirectory(db(), { tag: "forbearance" })).map((card) => card.id)).toEqual([id])

    expect(await unshareScriptAction(id)).toEqual({ ok: true })
    expect(await getScript(db(), pema.id, id)).toBeNull()
    expect(refresh).toHaveBeenCalledTimes(3)
  })

  it("give a creator a private copy of a shared script and take them to it", async () => {
    const id = await ready(pema)
    // Not shared: there is nothing to copy, and the refusal says so.
    expect(await copyScriptAction(id)).toEqual({ ok: false, message: "That script is no longer shared." })

    caller = pema
    await shareScriptAction(id, ["anger"])
    caller = tenzin
    const to = await redirected(copyScriptAction(id))
    expect(to).toMatch(/^\/studio\/script\/[0-9a-f-]{36}$/)
    const copy = await getScript(db(), tenzin.id, to!.split("/").pop()!)
    expect(copy).toMatchObject({ title: "Putting anger down", mine: true, shared: false, prompt: "" })
  })

  it("delete a creator's own script and go back to the list", async () => {
    const id = await ready(tenzin)
    expect(await redirected(deleteScriptAction(id))).toBe("/studio/script/scripts")
    expect(await getScript(db(), tenzin.id, id)).toBeNull()
  })
})
