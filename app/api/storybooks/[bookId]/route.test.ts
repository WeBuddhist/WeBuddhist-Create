import { MockImageModelV4, MockLanguageModelV4 } from "ai/test"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { proposeCast } from "@/lib/cast"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { finishFrame, startFrames } from "@/lib/frames"
import { ModelNotConfigured } from "@/lib/script/model"
import type { Brief } from "@/lib/script/rules"
import { approveLook, deleteScript, finishBrief, finishScript, startFromBrief, startScript } from "@/lib/scripts"
import { resetStorage } from "@/lib/storage"
import { createStorybook, getStorybook } from "@/lib/storybooks"
import { findOrCreateUser } from "@/lib/users"
import { startFakeS3 } from "@/tests/fake-s3"

import { POST } from "./cover/route"
import { GET } from "./route"

/* A storybook asked after, and a cover drawn for it, from the outside: the
   models say what the test tells them to. */

let caller: CurrentUser | null
let painter: MockImageModelV4 | Error
let writer: MockLanguageModelV4
let afterwards: Promise<unknown>[]
let s3: Awaited<ReturnType<typeof startFakeS3>>

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => caller }))
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => afterwards.push(work()) }))
vi.mock("@/lib/script/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/script/model")>()),
  scriptModel: () => ({ name: "test:model", model: writer }),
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
const draws = (images: Uint8Array[]) =>
  new MockImageModelV4({
    doGenerate: async () => ({
      images,
      isRetryable: false,
      warnings: [],
      response: { timestamp: new Date(), modelId: "test", headers: {} },
    }),
  })
const brief: Brief = {
  meaning: "A kept promise is worth more than a quick meal.",
  character: "A young fox.",
  setting: "A farm.",
  beats: { hook: "a", conflict: "b", journey: "c", turningPoint: "d", transformation: "e", lesson: "f" },
  teaching: "Generosity.",
}

async function storybook(userId: string) {
  const scriptId = await startScript(db(), userId, { prompt: "a fox", durationSeconds: 60 })
  await finishBrief(db(), scriptId, { brief, passages: [], model: "test:model", usage: {} })
  await startFromBrief(db(), userId, scriptId, brief)
  const written = { title: "The fox", body: "It waited.", language: "en", sources: [], tags: [], model: "test:model", usage: {} }
  await finishScript(db(), scriptId, written)
  await proposeCast(db(), userId, scriptId, { style: "Gouache.", palette: "Ochre.", cast: [] })
  await approveLook(db(), userId, scriptId)
  const [job] = await startFrames(db(), userId, scriptId, null)
  await finishFrame(db(), userId, job.frameId, { bytes: png(), mime: "image/png", filename: "a.png" }, "a prompt")
  return { scriptId, id: await createStorybook(db(), userId, scriptId) }
}
const ctx = (bookId: string) => ({ params: Promise.resolve({ bookId }) })
const read = (id: string) => GET(new Request(`http://localhost/api/storybooks/${id}`), ctx(id))
const draw = (id: string, body?: unknown) =>
  POST(
    new Request(`http://localhost/api/storybooks/${id}/cover`, { method: "POST", body: body && JSON.stringify(body) } as RequestInit),
    ctx(id),
  )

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
  painter = draws([png()])
  writer = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify({ prompt: "A fox under an old tree, at dusk." }) }],
      finishReason: { unified: "stop", raw: undefined },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 5, text: 5, reasoning: undefined },
      },
      warnings: [],
    }),
  })
  afterwards = []
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await s3.stop()
  await db().$client.end()
})

describe("a storybook's routes", () => {
  it("give the book to its owner only", async () => {
    const { id } = await storybook(caller!.id)
    expect(await (await read(id)).json()).toMatchObject({ storybook: { id, revision: 1, book: { cover: { title: "The fox" } } } })
    const pema = await findOrCreateUser(db(), { uid: "uid-pema", email: "pema@example.com", name: "Pema", picture: null })
    caller = { ...caller!, id: pema.id }
    expect((await read(id)).status).toBe(404)
    expect((await draw(id)).status).toBe(422)
    expect((await read("not-an-id")).status).toBe(404)
    caller = null
    expect((await read(id)).status).toBe(401)
    expect((await draw(id)).status).toBe(401)
  })

  it("mark the cover as being drawn, answer, and have the picture with the book's once it is", async () => {
    const { id } = await storybook(caller!.id)
    expect((await draw(id, { notes: "The fox under an old tree" })).status).toBe(202)
    await Promise.all(afterwards)
    expect(JSON.stringify(writer.doGenerateCalls[0].prompt)).toContain("The fox under an old tree")
    const drawn = (await getStorybook(db(), caller!.id, id))!
    expect(drawn).toMatchObject({ coverStatus: "drawn", coverError: null })
    expect(drawn.pictures.map((picture) => picture.filename)).toEqual(["a.png", "cover.png"])
  })

  it("record a drawing that gave no picture, for the creator to read", async () => {
    const { id } = await storybook(caller!.id)
    painter = draws([])
    expect((await draw(id)).status).toBe(202)
    await Promise.all(afterwards)
    expect(await getStorybook(db(), caller!.id, id)).toMatchObject({
      coverStatus: "failed",
      coverError: expect.stringContaining("picture"),
    })
  })

  it("refuse a cover without the story, with too much asked for, and with no picture model", async () => {
    const { id, scriptId } = await storybook(caller!.id)
    expect((await draw(id, { notes: "a".repeat(5_000) })).status).toBe(400)
    painter = new ModelNotConfigured("No picture model.")
    expect((await draw(id)).status).toBe(503)
    painter = draws([png()])
    await deleteScript(db(), caller!.id, scriptId)
    const refused = await draw(id)
    expect(refused.status).toBe(422)
    expect(await refused.json()).toMatchObject({ message: expect.stringContaining("is gone") })
  })
})
