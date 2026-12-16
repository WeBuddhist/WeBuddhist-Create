import { simulateReadableStream } from "ai"
import { MockLanguageModelV4 } from "ai/test"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { ModelNotConfigured } from "@/lib/script/model"
import type { Brief, Review } from "@/lib/script/rules"
import { getScript, listScripts } from "@/lib/scripts"
import { findOrCreateUser } from "@/lib/users"

import { POST, type GenerateLine } from "./route"

/* The route from the outside, one stage at a time: a request in, lines
   out, and a script row in the database, with a model that says what the
   test tells it to. */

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
    return { name: "test:model", model }
  },
}))

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const stop = { unified: "stop" as const, raw: undefined }

const brief: Brief = {
  meaning: "A fox learns that a kept promise is worth more than a quick meal.",
  character: "A young fox who wants to be trusted by the farm animals.",
  setting: "A farm at the edge of a forest, late summer.",
  beats: {
    hook: "The fox slips into the henhouse at night, and a hen asks it to wait until morning.",
    conflict: "The fox is hungry, and the other foxes laugh at a fox that waits.",
    journey: "It waits one night, then two, and the hunger grows.",
    turningPoint: "On the third morning the hen leads it to the fallen apples it had never seen.",
    transformation: "The fox shares the apples with the foxes that laughed.",
    lesson: "What is given freely feeds more than what is taken.",
  },
  teaching: "Generosity (dana), the first of the perfections.",
}
const review: Review = {
  understood: "A fox promises a hen to wait, and is fed in the end by waiting.",
  verdict: "pass",
  notes: [{ scene: 2, problem: "The other foxes appear with no introduction.", fix: "Give them a line in the first scene.", sure: true }],
}

/** One answer of the model when asked for an object: `value` as JSON text. */
const answers = (value: unknown) => ({
  content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value) }],
  finishReason: stop,
  usage,
  warnings: [],
})
const labels = answers({ title: "The fox who waited", tags: ["generosity"], language: "en" })

/** A model that plans the story: it answers with the brief. */
const plans = (planned: unknown = brief) => new MockLanguageModelV4({ doGenerate: answers(planned) })

/** A model that writes `pieces`, pausing `delay` ms before each, then labels the script. */
const writes = (pieces: string[], delay = 0) =>
  new MockLanguageModelV4({
    doStream: {
      stream: simulateReadableStream({
        chunkDelayInMs: delay,
        chunks: [
          { type: "text-start" as const, id: "text-1" },
          ...pieces.map((delta) => ({ type: "text-delta" as const, id: "text-1", delta })),
          { type: "text-end" as const, id: "text-1" },
          { type: "finish" as const, finishReason: stop, logprobs: undefined, usage },
        ],
      }),
    },
    doGenerate: [labels],
  })

/** A model that reads the script with fresh eyes: it answers with `read`. */
const reads = (read: unknown = review) => new MockLanguageModelV4({ doGenerate: answers(read) })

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

/** Plans a story through the route and returns its id, the row `briefed`. */
const planned = async (prompt = "a story about a fox and a promise") => {
  model = plans()
  const lines = await linesOf(await ask({ stage: "brief", prompt, durationSeconds: 120 }))
  expect(lines.at(-1)?.type).toBe("done")
  return lines[0].type === "started" ? lines[0].id : ""
}

/** Plans and writes a story through the route and returns its id, the row `ready`. */
const written = async () => {
  const id = await planned()
  model = writes(["# The fox who waited\n\n", "[Visual: a henhouse at night]\n", "The fox waited."])
  expect((await linesOf(await ask({ stage: "script", id, brief }))).at(-1)?.type).toBe("done")
  return id
}

/** Plans, writes and reviews a story through the route and returns its id, the row `ready` with its review. */
const reviewed = async () => {
  const id = await written()
  model = reads()
  expect((await linesOf(await ask({ stage: "review", id }))).at(-1)?.type).toBe("done")
  return id
}

beforeEach(async () => {
  await db().delete(users)
  const user = await findOrCreateUser(db(), { uid: "uid-tenzin", email: "tenzin@example.com", name: "Tenzin", picture: null })
  caller = { id: user.id, email: user.email, name: user.name, picture: null, timezone: null }
  model = plans()
  afterwards = []
  delete process.env.LIBRARY_API_KEY
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await db().$client.end()
})

describe("POST /api/scripts/generate", () => {
  it("plans the story first: the brief comes down the stream and waits on the row", async () => {
    const response = await ask({ stage: "brief", prompt: "a story about a fox and a promise", durationSeconds: 120 })
    expect(response.status).toBe(200)
    expect(response.headers.get("Content-Type")).toContain("application/x-ndjson")

    const lines = await linesOf(response)
    const id = lines[0].type === "started" ? lines[0].id : ""
    expect(lines).toEqual([
      { type: "started", id: expect.stringMatching(/^[0-9a-f-]{36}$/) },
      { type: "brief", brief },
      { type: "done", id },
    ])
    expect(await getScript(db(), caller!.id, id)).toMatchObject({
      status: "briefed",
      body: "",
      brief,
      review: null,
      prompt: "a story about a fox and a promise",
      durationSeconds: 120,
    })
  })

  it("writes the script from the brief as the creator edited it, and does not review it unasked", async () => {
    const id = await planned()
    model = writes(["# The fox who waited\n\n", "[Visual: a henhouse at night]\n", "The fox waited."])
    const edited = { ...brief, meaning: "A fox learns that patience feeds." }
    const lines = await linesOf(await ask({ stage: "script", id, brief: edited }))

    expect(lines).toEqual([
      { type: "started", id },
      { type: "text", delta: "# The fox who waited\n\n" },
      { type: "text", delta: "[Visual: a henhouse at night]\n" },
      { type: "text", delta: "The fox waited." },
      { type: "done", id },
    ])
    expect(await getScript(db(), caller!.id, id)).toMatchObject({
      status: "ready",
      title: "The fox who waited",
      body: "[Visual: a henhouse at night]\nThe fox waited.",
      brief: edited,
      review: null,
      tags: ["generosity"],
      language: "en",
    })
    // The whole story was one run of the day's allowance.
    expect(await listScripts(db(), caller!.id)).toHaveLength(1)
  })

  it("reads a finished script with fresh eyes when asked, and keeps the review with it", async () => {
    const id = await written()
    model = reads()
    const lines = await linesOf(await ask({ stage: "review", id }))

    expect(lines).toEqual([{ type: "started", id }, { type: "reviewing" }, { type: "review", review }, { type: "done", id }])
    expect(await getScript(db(), caller!.id, id)).toMatchObject({
      status: "ready",
      body: "[Visual: a henhouse at night]\nThe fox waited.",
      review,
    })
    // The reviewer was shown the script and nothing else.
    const shown = JSON.stringify((model as MockLanguageModelV4).doGenerateCalls[0].prompt)
    expect(shown).toContain("The fox waited.")
    expect(shown).not.toContain("a story about a fox and a promise")
    expect(shown).not.toContain(brief.meaning)
    // A review is not a run of the day's allowance.
    expect(await listScripts(db(), caller!.id)).toHaveLength(1)

    // Asked again, the new review takes the place of the old.
    const again = { ...review, verdict: "fail" as const, notes: [] }
    model = reads(again)
    expect((await linesOf(await ask({ stage: "review", id }))).at(-1)?.type).toBe("done")
    expect((await getScript(db(), caller!.id, id))?.review).toEqual(again)
  })

  it("keeps the script, and its earlier review, when the reviewer cannot read it", async () => {
    const id = await reviewed()
    model = reads("I would rather not.")
    const lines = await linesOf(await ask({ stage: "review", id }))

    expect(lines.map((line) => line.type)).toEqual(["started", "reviewing", "failed"])
    expect(lines.at(-1)).toMatchObject({ type: "failed", id, message: expect.stringMatching(/without a review/) })
    expect(await getScript(db(), caller!.id, id)).toMatchObject({
      status: "ready",
      body: "[Visual: a henhouse at night]\nThe fox waited.",
      review,
    })
  })

  it("finishes the script when the page stops listening", async () => {
    const id = await planned()
    model = writes(["# The fox who waited\n\n", "The fox ", "waited."], 20)
    const response = await ask({ stage: "script", id, brief })
    const reader = response.body!.getReader()
    const first = JSON.parse(new TextDecoder().decode((await reader.read()).value)) as GenerateLine
    await reader.cancel()

    await Promise.all(afterwards)
    expect(first).toEqual({ type: "started", id })
    expect(await getScript(db(), caller!.id, id)).toMatchObject({ status: "ready", body: "The fox waited.", review: null })
  })

  it("ends with the reason when the writing fails, keeps the plan, and lets it be written again", async () => {
    const id = await planned()
    model = writes(["   "])
    const lines = await linesOf(await ask({ stage: "script", id, brief }))

    expect(lines.at(-1)).toMatchObject({ type: "failed", id, message: expect.stringMatching(/without writing a script/) })
    expect(await getScript(db(), caller!.id, id)).toMatchObject({
      status: "failed",
      brief,
      errorMessage: expect.stringMatching(/without writing a script/),
    })

    model = writes(["# The fox who waited\n\n", "The fox waited."])
    expect((await linesOf(await ask({ stage: "script", id, brief }))).at(-1)).toEqual({ type: "done", id })
    expect((await getScript(db(), caller!.id, id))?.status).toBe("ready")
  })

  it("ends with the reason when the planning fails", async () => {
    model = plans("I would rather not.")
    const lines = await linesOf(await ask({ stage: "brief", prompt: "a story about a fox", durationSeconds: 120 }))

    expect(lines.at(-1)).toMatchObject({ type: "failed", message: expect.stringMatching(/without planning the story/) })
    const [script] = await listScripts(db(), caller!.id)
    expect(script.status).toBe("failed")
    expect(await getScript(db(), caller!.id, script.id)).toMatchObject({
      brief: null,
      errorMessage: expect.stringMatching(/without planning/),
    })
  })

  it("revises a finished script as a new script that names the one it revised", async () => {
    const id = await reviewed()
    model = writes(["# The fox who waited\n\n", "The fox waited, and the hen kept her word."])
    const lines = await linesOf(await ask({ stage: "revise", id, notes: "Let the hen keep her word on screen." }))

    const revised = lines[0].type === "started" ? lines[0].id : ""
    expect(revised).not.toBe(id)
    expect(lines.at(-1)).toEqual({ type: "done", id: revised })
    expect(await getScript(db(), caller!.id, revised)).toMatchObject({
      status: "ready",
      body: "The fox waited, and the hen kept her word.",
      brief,
      revisedFromId: id,
      revisedIntoIds: [],
    })
    expect(await getScript(db(), caller!.id, id)).toMatchObject({ revisedFromId: null, revisedIntoIds: [revised] })
    // The writer was handed the earlier script and the notes.
    const asked = JSON.stringify((model as MockLanguageModelV4).doStreamCalls[0].prompt)
    expect(asked).toContain("Let the hen keep her word on screen.")
    expect(asked).toContain("The fox waited.")
    expect(asked).toContain("The other foxes appear with no introduction.")
    // The revision is not reviewed until asked.
    expect((await getScript(db(), caller!.id, revised))?.review).toBeNull()
    // Two runs of the day's allowance.
    expect(await listScripts(db(), caller!.id)).toHaveLength(2)
  })

  it("refuses, in words, before anything starts", async () => {
    const empty = await ask({ stage: "brief", prompt: "  ", durationSeconds: 60 })
    expect(empty.status).toBe(422)
    expect(await empty.json()).toMatchObject({ error: "refused", message: "Say what the script should be about." })

    expect((await ask({ stage: "brief", prompt: "anger", durationSeconds: "long" })).status).toBe(400)
    expect((await ask({ prompt: "anger", durationSeconds: 60 })).status).toBe(400)
    expect((await ask({ stage: "script", id: "not-an-id", brief })).status).toBe(400)
    expect((await ask("not an object")).status).toBe(400)
    expect(await listScripts(db(), caller!.id)).toEqual([])

    // A script asked of a story that is not waiting for one.
    const id = await written()
    const again = await ask({ stage: "script", id, brief })
    expect(again.status).toBe(422)
    expect((await again.json()).message).toMatch(/not waiting to be written/)
    // A revision, or a review, asked of a story that is not finished.
    const unfinished = await planned()
    const revise = await ask({ stage: "revise", id: unfinished, notes: "" })
    expect(revise.status).toBe(422)
    expect((await revise.json()).message).toMatch(/Only a finished script/)
    const review = await ask({ stage: "review", id: unfinished })
    expect(review.status).toBe(422)
    expect((await review.json()).message).toMatch(/Only a finished script of yours can be reviewed/)
    expect((await getScript(db(), caller!.id, unfinished))?.status).toBe("briefed")
  })

  it("refuses a second run while the first is going", async () => {
    const id = await planned()
    model = writes(["# The fox who waited\n\n", "Slowly."], 30)
    const first = await ask({ stage: "script", id, brief })
    const second = await ask({ stage: "brief", prompt: "a story on joy", durationSeconds: 60 })

    expect(second.status).toBe(422)
    expect((await second.json()).message).toMatch(/still being written/)
    expect((await linesOf(first)).at(-1)?.type).toBe("done")
  })

  it("opens no script where no model is set up", async () => {
    model = new ModelNotConfigured("OPENROUTER_API_KEY is not set on this deployment.")
    const response = await ask({ stage: "brief", prompt: "a story about a fox", durationSeconds: 60 })
    expect(response.status).toBe(503)
    expect((await response.json()).error).toBe("model_off")
    expect(await listScripts(db(), caller!.id)).toEqual([])
  })

  it("asks who is calling", async () => {
    caller = null
    expect((await ask({ stage: "brief", prompt: "a story about a fox", durationSeconds: 60 })).status).toBe(401)
  })
})
