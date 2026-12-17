import { MockImageModelV4, MockLanguageModelV4 } from "ai/test"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { finishSheet, proposeCast, startSheet } from "@/lib/cast"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { ModelNotConfigured } from "@/lib/script/model"
import type { Brief } from "@/lib/script/rules"
import { approveLook, finishBrief, finishScript, getScript, startFromBrief, startScript } from "@/lib/scripts"
import { resetStorage } from "@/lib/storage"
import { findOrCreateUser } from "@/lib/users"
import { startFakeS3 } from "@/tests/fake-s3"

import { POST } from "./route"

/* The route from the outside: the frames are opened at once, the two
   models (which say what the test tells them to) write and draw after the
   answer, a few scenes at a time, and the frames are on the script when the
   page next asks. */

let caller: CurrentUser | null
let writer: MockLanguageModelV4 | Error
let painter: MockImageModelV4 | Error
let afterwards: Promise<unknown>[]
let s3: Awaited<ReturnType<typeof startFakeS3>>
let painted: { prompt: string | undefined; files: unknown }[]

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => caller }))
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => afterwards.push(work()) }))
vi.mock("@/lib/script/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/script/model")>()),
  scriptModel: () => {
    if (writer instanceof Error) throw writer
    return { name: "test:model", model: writer }
  },
  imageModel: () => {
    if (painter instanceof Error) throw painter
    return { name: "test:picture", model: painter }
  },
}))

const png = () => {
  const bytes = new Uint8Array(64)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return bytes
}
const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const writes = (prompt: string) =>
  new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: "text" as const, text: JSON.stringify({ prompt }) }],
      finishReason: { unified: "stop" as const, raw: undefined },
      usage,
      warnings: [],
    },
  })
const draws = (images: Uint8Array[]) =>
  new MockImageModelV4({
    doGenerate: async (options) => {
      painted.push({ prompt: options.prompt, files: options.files })
      // An empty answer is retried by the SDK unless the model says retrying will not help.
      return { images, isRetryable: false, warnings: [], response: { timestamp: new Date(), modelId: "test", headers: {} } }
    },
  })
/** A painter that does not answer until `count` frames have been asked for together. */
const drawsTogether = (count: number) => {
  let asked = 0
  let go: () => void
  const all = new Promise<void>((resolve) => (go = resolve))
  return new MockImageModelV4({
    doGenerate: async () => {
      if (++asked === count) go()
      await all
      return { images: [png()], warnings: [], response: { timestamp: new Date(), modelId: "test", headers: {} } }
    },
  })
}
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
  cast: [{ name: "The fox", role: "character" as const, description: "A young fox, rust-red.", features: "A notch in the left ear." }],
}

const ask = (scriptId: string, body?: unknown) =>
  POST(
    new Request(`http://localhost/api/scripts/${scriptId}/frames`, {
      method: "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ scriptId }) },
  )

/** A finished two-scene story with its look approved (unless told otherwise) and the fox's sheet drawn. */
async function story(userId: string, approve = true) {
  const id = await startScript(db(), userId, { prompt: "a story about a fox", durationSeconds: 120 })
  await finishBrief(db(), id, { brief, passages: [], model: "test:model", usage: {} })
  await startFromBrief(db(), userId, id, brief)
  await finishScript(db(), id, {
    title: "The fox",
    body: "# The fox\n\n[Visual: the fox at the henhouse]\nIt came.\n\n[Visual: an empty yard]\nIt waited.",
    language: "en",
    sources: [],
    tags: [],
    model: "test:model",
    usage: {},
  })
  await proposeCast(db(), userId, id, proposal)
  if (!approve) return id
  await approveLook(db(), userId, id)
  const [fox] = (await getScript(db(), userId, id))!.look.characters
  await startSheet(db(), userId, id, fox.id)
  await finishSheet(db(), userId, fox.id, { bytes: png(), mime: "image/png", filename: "fox.png" })
  return id
}

beforeAll(async () => {
  s3 = await startFakeS3()
  s3.use()
  resetStorage()
})
beforeEach(async () => {
  await db().delete(users)
  s3.objects.clear()
  const user = await findOrCreateUser(db(), { uid: "uid-tenzin", email: "tenzin@example.com", name: "Tenzin", picture: null })
  caller = { id: user.id, email: user.email, name: user.name, picture: null, timezone: null }
  writer = writes("The fox, left of frame, at the henhouse door.")
  painter = draws([png()])
  painted = []
  afterwards = []
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await s3.stop()
  await db().$client.end()
})

describe("POST /api/scripts/[scriptId]/frames", () => {
  it("opens every scene, answers, and has the frames drawn with the sheets when the page next asks", async () => {
    const id = await story(caller!.id)
    const response = await ask(id)
    expect(response.status).toBe(202)
    const answer = await response.json()
    expect(answer).toMatchObject({ ok: true, frames: [{ sceneIndex: 1 }, { sceneIndex: 2 }] })

    await Promise.all(afterwards)
    const frames = (await getScript(db(), caller!.id, id))!.frames
    expect(frames.map((frame) => [frame.sceneIndex, frame.status])).toEqual([
      [1, "drawn"],
      [2, "drawn"],
    ])
    expect(frames[0].prompt).toContain("The fox, left of frame")
    expect(frames[0].picture).toMatchObject({ mime: "image/png", filename: "scene-1.png" })
    // The sheet of the fox goes with scene 1, where the fox is; scene 2 has nobody.
    expect(painted).toHaveLength(2)
    // They are drawn at the same time, so either may come first.
    const withFox = painted.filter((asked) => asked.prompt?.includes("picture 1 is The fox"))
    expect(withFox).toMatchObject([{ files: [{ type: "file", mediaType: "image/png" }] }])
    expect(painted.filter((asked) => asked.files === undefined)).toHaveLength(1)
    expect(s3.objects.size).toBe(3)
  })

  it("draws scenes at the same time", async () => {
    const id = await story(caller!.id)
    painter = drawsTogether(2)
    await ask(id)
    await Promise.all(afterwards)
    expect((await getScript(db(), caller!.id, id))!.frames.map((frame) => frame.status)).toEqual(["drawn", "drawn"])
  })

  it("draws the scenes named, and records a drawing that gave no picture", async () => {
    const id = await story(caller!.id)
    painter = draws([])
    expect((await ask(id, { scenes: [2] })).status).toBe(202)
    await Promise.all(afterwards)
    const [failed] = (await getScript(db(), caller!.id, id))!.frames
    expect(failed).toMatchObject({ sceneIndex: 2, status: "failed", errorMessage: expect.stringContaining("without a picture") })
  })

  it("refuses before the look is approved, a scene not in the script, a scene being drawn, and with no model", async () => {
    const open = await story(caller!.id, false)
    const refused = await ask(open)
    expect(refused.status).toBe(422)
    expect(await refused.json()).toMatchObject({ error: "refused", message: expect.stringContaining("Approve the look first") })

    const id = await story(caller!.id)
    expect((await ask(id, { scenes: [7] })).status).toBe(422)
    expect((await ask(id, { scenes: [] })).status).toBe(400)
    expect((await ask(id, { scenes: [1] })).status).toBe(202)
    expect((await ask(id, { scenes: [1] })).status).toBe(422)
    await Promise.all(afterwards)

    painter = new ModelNotConfigured("No picture model.")
    expect((await ask(id)).status).toBe(503)
    painter = draws([png()])
    writer = new ModelNotConfigured("No script model.")
    expect((await ask(id)).status).toBe(503)

    expect((await ask("not-an-id")).status).toBe(400)
    caller = null
    expect((await ask(id)).status).toBe(401)
  })
})
