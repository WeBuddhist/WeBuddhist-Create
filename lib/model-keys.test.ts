import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { open } from "@/lib/crypto"
import { db } from "@/lib/db"
import { modelKeys, users } from "@/lib/db/schema"
import { chooseModel, chosenModel, listModelKeys, modelForChoice, removeModelKey, saveModelKey } from "@/lib/model-keys"
import { ScriptError } from "@/lib/scripts"
import { findOrCreateUser } from "@/lib/users"

/* The keys creators bring, as the database keeps them: sealed, one a
   service, never shown whole again; and the choice of model each key
   carries with it. */

let tenzin: string
let pema: string
const now = new Date("2026-12-15T10:00:00Z")

beforeEach(async () => {
  await db().delete(users)
  tenzin = (await findOrCreateUser(db(), { uid: "uid-tenzin", email: "tenzin@example.com", name: "Tenzin", picture: null })).id
  pema = (await findOrCreateUser(db(), { uid: "uid-pema", email: "pema@example.com", name: "Pema", picture: null })).id
  delete process.env.ANTHROPIC_API_KEY
})
afterAll(async () => {
  await db().$client.end()
})

describe("a creator's keys", () => {
  it("are kept sealed, one a service, and listed by their last characters only", async () => {
    expect(await saveModelKey(db(), tenzin, "google", "AIzaSyExample1234", now)).toBe("1234")
    await saveModelKey(db(), tenzin, "anthropic", "sk-ant-first-0001", now)
    // A second key for the same service takes the first one's place.
    expect(await saveModelKey(db(), tenzin, "anthropic", "sk-ant-second-0002", now)).toBe("0002")

    expect(await listModelKeys(db(), tenzin)).toEqual([
      { provider: "google", hint: "1234" },
      { provider: "anthropic", hint: "0002" },
    ])
    expect(await listModelKeys(db(), pema)).toEqual([])

    const rows = await db().select().from(modelKeys).where(eq(modelKeys.userId, tenzin))
    expect(rows).toHaveLength(2)
    for (const row of rows) expect(row.keyEnc).not.toContain(row.provider === "google" ? "AIzaSy" : "sk-ant")
    const anthropic = rows.find((row) => row.provider === "anthropic")!
    expect(open("model-keys", anthropic.keyEnc, `model-key:${tenzin}:anthropic`)).toBe("sk-ant-second-0002")
    // Sealed to this creator and service: the same bytes under another name do not open.
    expect(() => open("model-keys", anthropic.keyEnc, `model-key:${pema}:anthropic`)).toThrow()
  })

  it("make their service the creator's model, and removing one goes back to the studio's", async () => {
    expect(await chosenModel(db(), tenzin)).toBe("studio")
    await saveModelKey(db(), tenzin, "google", "AIzaSyExample1234", now)
    expect(await chosenModel(db(), tenzin)).toBe("own:google:gemini-3.1-pro-preview")
    await saveModelKey(db(), tenzin, "openai", "sk-proj-example-5678", now)
    expect(await chosenModel(db(), tenzin)).toBe("own:openai:gpt-6.2-astra")

    // Removing a key not written with changes nothing but the keys.
    await removeModelKey(db(), tenzin, "google", now)
    expect(await chosenModel(db(), tenzin)).toBe("own:openai:gpt-6.2-astra")
    await removeModelKey(db(), tenzin, "openai", now)
    expect(await chosenModel(db(), tenzin)).toBe("studio")
    expect(await listModelKeys(db(), tenzin)).toEqual([])
  })

  it("can be chosen between, model by model, but a service with no key cannot be chosen", async () => {
    await saveModelKey(db(), tenzin, "google", "AIzaSyExample1234", now)
    await chooseModel(db(), tenzin, "studio", now)
    expect(await chosenModel(db(), tenzin)).toBe("studio")
    await chooseModel(db(), tenzin, "own:google:gemini-3.5-flash", now)
    expect(await chosenModel(db(), tenzin)).toBe("own:google:gemini-3.5-flash")
    await expect(chooseModel(db(), tenzin, "own:anthropic:claude-opus-5-5", now)).rejects.toThrow(ScriptError)
    await expect(chooseModel(db(), tenzin, "own:anthropic:claude-opus-5-5", now)).rejects.toThrow(/Add a key from Anthropic first/)
    // A remembered model no longer offered is the studio's model.
    await db().update(users).set({ scriptModel: "own:google:gemini-1.0-pro" }).where(eq(users.id, tenzin))
    expect(await chosenModel(db(), tenzin)).toBe("studio")
    // So is a remembered choice whose key has since gone.
    await chooseModel(db(), tenzin, "own:google:gemini-3.5-flash", now)
    await db().delete(modelKeys).where(eq(modelKeys.userId, tenzin))
    expect(await chosenModel(db(), tenzin)).toBe("studio")
  })

  it("write with the creator's own key, and refuse a service they have no key for", async () => {
    await saveModelKey(db(), tenzin, "google", "AIzaSyExample1234", now)
    const own = await modelForChoice(db(), tenzin, "own:google:gemini-3.5-flash")
    expect(own).toMatchObject({ name: "google:gemini-3.5-flash", own: true, model: { modelId: "gemini-3.5-flash" } })
    await expect(modelForChoice(db(), tenzin, "own:anthropic:claude-opus-5-5")).rejects.toThrow(/no key from Anthropic saved/)
    await expect(modelForChoice(db(), pema, "own:google:gemini-3.5-flash")).rejects.toThrow(ScriptError)
    // The studio's model is the studio's business, not the creator's.
    process.env.ANTHROPIC_API_KEY = "key"
    expect(await modelForChoice(db(), tenzin, "studio")).toMatchObject({ name: "anthropic:claude-sonnet-5-5", own: false })
  })
})
