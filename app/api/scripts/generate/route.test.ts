import { simulateReadableStream } from "ai"
import { MockLanguageModelV4 } from "ai/test"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { ModelNotConfigured } from "@/lib/script/model"
import { getScript, listScripts } from "@/lib/scripts"
import { findOrCreateUser } from "@/lib/users"

import { POST, type GenerateLine } from "./route"

/* The route from the outside: a request in, lines out, and a script in
   the database, with a model that says what the test tells it to. */

let caller: CurrentUser | null
let model: MockLanguageModelV4 | Error
/** Work the route asked to have finished after the response. */
let afterwards: Promise<unknown>[]

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => caller }))
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => afterwards.push(work()) }))
vi.mock("@/lib/script/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/script/model")>()),
  scriptModel: () => {
    if (model instanceof Error) throw model
    return { name: "test:model", model, own: false }
  },
}))

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const stop = { unified: "stop" as const, raw: undefined }

/** A model that writes `pieces`, pausing `delay` ms before each. */
const writes = (pieces: string[], delay = 0) =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunkDelayInMs: delay,
        chunks: [
          { type: "text-start" as const, id: "text-1" },
          ...pieces.map((delta) => ({ type: "text-delta" as const, id: "text-1", delta })),
          { type: "text-end" as const, id: "text-1" },
          { type: "finish" as const, finishReason: stop, logprobs: undefined, usage },
        ],
      }),
    }),
    doGenerate: async () => ({
      content: [{ type: "text" as const, text: JSON.stringify({ title: "On anger", tags: ["anger"], language: "en" }) }],
      finishReason: stop,
      usage,
      warnings: [],
    }),
  })

const ask = (body: unknown) =>
  POST(
    new Request("http://localhost/api/scripts/generate", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
  )

const linesOf = async (response: Response): Promise<GenerateLine[]> =>
  (await response.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))

beforeEach(async () => {
  await db().delete(users)
  const user = await findOrCreateUser(db(), { uid: "uid-tenzin", email: "tenzin@example.com", name: "Tenzin", picture: null })
  caller = { id: user.id, email: user.email, name: user.name, picture: null, timezone: null }
  model = writes(["# On anger\n\n", "Anger burns ", "the one who holds it."])
  afterwards = []
  delete process.env.LIBRARY_API_KEY
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await db().$client.end()
})

describe("POST /api/scripts/generate", () => {
  it("answers with the run, line by line, and leaves the script finished", async () => {
    const response = await ask({ prompt: "a script on anger", durationSeconds: 60 })
    expect(response.status).toBe(200)
    expect(response.headers.get("Content-Type")).toContain("application/x-ndjson")

    const lines = await linesOf(response)
    const id = lines[0].type === "started" ? lines[0].id : ""
    expect(lines).toEqual([
      { type: "started", id: expect.stringMatching(/^[0-9a-f-]{36}$/) },
      { type: "text", delta: "# On anger\n\n" },
      { type: "text", delta: "Anger burns " },
      { type: "text", delta: "the one who holds it." },
      { type: "done", id },
    ])
    expect(await getScript(db(), caller!.id, id)).toMatchObject({
      status: "ready",
      title: "On anger",
      body: "Anger burns the one who holds it.",
      prompt: "a script on anger",
      durationSeconds: 60,
      tags: ["anger"],
      language: "en",
    })
  })

  it("finishes the script when the page stops listening", async () => {
    model = writes(["# On anger\n\n", "Anger burns ", "the one who holds it."], 20)
    const response = await ask({ prompt: "a script on anger", durationSeconds: 60 })
    const reader = response.body!.getReader()
    const first = JSON.parse(new TextDecoder().decode((await reader.read()).value)) as GenerateLine
    await reader.cancel()

    await Promise.all(afterwards)
    expect(first.type).toBe("started")
    expect(await getScript(db(), caller!.id, first.type === "started" ? first.id : "")).toMatchObject({
      status: "ready",
      body: "Anger burns the one who holds it.",
    })
  })

  it("ends with the reason when the run fails, and records it on the script", async () => {
    model = writes(["   "])
    const lines = await linesOf(await ask({ prompt: "a script on anger", durationSeconds: 60 }))

    const last = lines.at(-1)!
    expect(last).toMatchObject({ type: "failed", message: expect.stringMatching(/without writing a script/) })
    const [script] = await listScripts(db(), caller!.id)
    expect(script.status).toBe("failed")
    expect((await getScript(db(), caller!.id, script.id))?.errorMessage).toMatch(/without writing a script/)
  })

  it("refuses, in words, before anything starts", async () => {
    const empty = await ask({ prompt: "  ", durationSeconds: 60 })
    expect(empty.status).toBe(422)
    expect(await empty.json()).toMatchObject({ error: "refused", message: "Say what the script should be about." })

    expect((await ask({ prompt: "anger", durationSeconds: "long" })).status).toBe(400)
    expect((await ask("not an object")).status).toBe(400)
    expect(await listScripts(db(), caller!.id)).toEqual([])
  })

  it("refuses a model the creator has no key for, and one it does not know", async () => {
    const unkeyed = await ask({ prompt: "a script on anger", durationSeconds: 60, model: "own:google:gemini-3.5-flash" })
    expect(unkeyed.status).toBe(422)
    expect((await unkeyed.json()).message).toMatch(/no key from Google/)

    const unknown = await ask({ prompt: "a script on anger", durationSeconds: 60, model: "own:google:gemini-1.0-pro" })
    expect(unknown.status).toBe(422)
    expect((await unknown.json()).message).toMatch(/Choose a model from the menu/)
    expect(await listScripts(db(), caller!.id)).toEqual([])
  })

  it("refuses a second run while the first is going", async () => {
    model = writes(["# On anger\n\n", "Slowly."], 30)
    const first = await ask({ prompt: "a script on anger", durationSeconds: 60 })
    const second = await ask({ prompt: "a script on joy", durationSeconds: 60 })

    expect(second.status).toBe(422)
    expect((await second.json()).message).toMatch(/still being written/)
    expect((await linesOf(first)).at(-1)?.type).toBe("done")
  })

  it("opens no script where no model is set up", async () => {
    model = new ModelNotConfigured("ANTHROPIC_API_KEY is not set on this deployment.")
    const response = await ask({ prompt: "a script on anger", durationSeconds: 60 })
    expect(response.status).toBe(503)
    expect((await response.json()).error).toBe("model_off")
    expect(await listScripts(db(), caller!.id)).toEqual([])
  })

  it("asks who is calling", async () => {
    caller = null
    expect((await ask({ prompt: "a script on anger", durationSeconds: 60 })).status).toBe(401)
  })
})
