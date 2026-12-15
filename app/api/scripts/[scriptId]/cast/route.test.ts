import { MockLanguageModelV4 } from "ai/test"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { ModelNotConfigured } from "@/lib/script/model"
import type { Brief } from "@/lib/script/rules"
import { approveLook, finishBrief, finishScript, startFromBrief, startScript } from "@/lib/scripts"
import { findOrCreateUser } from "@/lib/users"

import { POST, type CastResponse } from "./route"

/* The route from the outside: a finished script in, the look proposed by
   a model that says what the test tells it to, and the script as it now
   stands out. */

let caller: CurrentUser | null
let model: MockLanguageModelV4 | Error

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => caller }))
vi.mock("@/lib/script/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/script/model")>()),
  scriptModel: () => {
    if (model instanceof Error) throw model
    return { name: "test:model", model }
  },
}))

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const says = (value: unknown) =>
  new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: "text" as const, text: JSON.stringify(value) }],
      finishReason: { unified: "stop" as const, raw: undefined },
      usage,
      warnings: [],
    },
  })
const brief: Brief = {
  meaning: "A fox learns that a kept promise is worth more than a quick meal.",
  character: "A young fox.",
  setting: "A farm.",
  beats: { hook: "a", conflict: "b", journey: "c", turningPoint: "d", transformation: "e", lesson: "f" },
  teaching: "Generosity.",
}
const proposal = {
  style: "Gouache on rough paper.",
  palette: "Ochre, rust, indigo.",
  cast: [{ name: "The fox", role: "character", description: "A young fox, rust-red.", features: "A notch in the left ear." }],
}

const ask = (id: string) =>
  POST(new Request(`http://localhost/api/scripts/${id}/cast`, { method: "POST" }), { params: Promise.resolve({ scriptId: id }) })

async function story(userId: string, planned = true) {
  const id = await startScript(db(), userId, { prompt: "a story about a fox", durationSeconds: 120 })
  if (planned) {
    await finishBrief(db(), id, { brief, passages: [], model: "test:model", usage: {} })
    await startFromBrief(db(), userId, id, brief)
  }
  await finishScript(db(), id, {
    title: "The fox",
    body: "# The fox\n\nIt waited.",
    language: "en",
    sources: [],
    tags: [],
    review: null,
    model: "test:model",
    usage: {},
  })
  return id
}

beforeEach(async () => {
  await db().delete(users)
  const user = await findOrCreateUser(db(), { uid: "uid-tenzin", email: "tenzin@example.com", name: "Tenzin", picture: null })
  caller = { id: user.id, email: user.email, name: user.name, picture: null, timezone: null }
  model = says(proposal)
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await db().$client.end()
})

describe("POST /api/scripts/[scriptId]/cast", () => {
  it("proposes the look of a finished script and answers with the script as it now stands", async () => {
    const id = await story(caller!.id)
    const response = await ask(id)
    expect(response.status).toBe(200)
    const { script } = (await response.json()) as CastResponse
    expect(script.look).toMatchObject({ style: "Gouache on rough paper.", palette: "Ochre, rust, indigo.", approvedAt: null })
    expect(script.look.characters).toEqual([expect.objectContaining({ name: "The fox", role: "character", sheetStatus: "none" })])
  })

  it("refuses a script that is not finished, has no plan, or whose look is approved, and someone else's", async () => {
    const unplanned = await story(caller!.id, false)
    expect(await (await ask(unplanned)).json()).toMatchObject({ error: "refused", message: expect.stringContaining("no plan") })

    const approved = await story(caller!.id)
    await ask(approved)
    await approveLook(db(), caller!.id, approved)
    expect((await ask(approved)).status).toBe(422)

    const theirs = await story(
      (await findOrCreateUser(db(), { uid: "uid-pema", email: "pema@example.com", name: "Pema", picture: null })).id,
    )
    expect((await ask(theirs)).status).toBe(404)

    // Last, since a creator has one run at a time.
    const unfinished = await startScript(db(), caller!.id, { prompt: "x", durationSeconds: 60 })
    expect(await (await ask(unfinished)).json()).toMatchObject({
      error: "refused",
      message: expect.stringContaining("wait for the script"),
    })
  })

  it("says so when the model gives no cast, and when there is no model, and when nobody is signed in", async () => {
    const id = await story(caller!.id)
    model = says({ style: "x" })
    const failed = await ask(id)
    expect(failed.status).toBe(502)
    expect(await failed.json()).toMatchObject({ error: "failed", message: expect.any(String) })

    model = new ModelNotConfigured("No model.")
    expect((await ask(id)).status).toBe(503)

    caller = null
    expect((await ask(id)).status).toBe(401)
  })
})
