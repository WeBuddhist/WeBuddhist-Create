import { MockImageModelV4 } from "ai/test"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { proposeCast } from "@/lib/cast"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { ModelNotConfigured } from "@/lib/script/model"
import type { Brief } from "@/lib/script/rules"
import { approveLook, finishBrief, finishScript, getScript, startFromBrief, startScript } from "@/lib/scripts"
import { resetStorage } from "@/lib/storage"
import { findOrCreateUser } from "@/lib/users"
import { startFakeS3 } from "@/tests/fake-s3"

import { POST } from "./route"

/* The route from the outside: the member is marked drawing at once, the
   picture model (which says what the test tells it to) draws after the
   answer, and the sheet is on the script when the page next asks. */

let caller: CurrentUser | null
let model: MockImageModelV4 | Error
let afterwards: Promise<unknown>[]
let s3: Awaited<ReturnType<typeof startFakeS3>>

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => caller }))
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => afterwards.push(work()) }))
vi.mock("@/lib/script/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/script/model")>()),
  imageModel: () => {
    if (model instanceof Error) throw model
    return { name: "test:picture", model }
  },
}))

const png = () => {
  const bytes = new Uint8Array(64)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return bytes
}
const draws = (images: Uint8Array[]) =>
  new MockImageModelV4({
    // An empty answer is retried by the SDK unless the model says retrying will not help.
    doGenerate: async () => ({
      images,
      isRetryable: false,
      warnings: [],
      response: { timestamp: new Date(), modelId: "test", headers: {} },
    }),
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
  cast: [{ name: "The fox", role: "character" as const, description: "A young fox, rust-red.", features: "A notch in the left ear." }],
}

const ask = (scriptId: string, characterId: string) =>
  POST(new Request(`http://localhost/api/scripts/${scriptId}/characters/${characterId}/draw`, { method: "POST" }), {
    params: Promise.resolve({ scriptId, characterId }),
  })

/** A finished story with its look proposed; approved unless told otherwise. */
async function story(userId: string, approve = true) {
  const id = await startScript(db(), userId, { prompt: "a story about a fox", durationSeconds: 120 })
  await finishBrief(db(), id, { brief, passages: [], model: "test:model", usage: {} })
  await startFromBrief(db(), userId, id, brief)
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
  await proposeCast(db(), userId, id, proposal)
  if (approve) await approveLook(db(), userId, id)
  const script = await getScript(db(), userId, id)
  return { id, fox: script!.look.characters[0].id }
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
  model = draws([png()])
  afterwards = []
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await s3.stop()
  await db().$client.end()
})

describe("POST /api/scripts/[scriptId]/characters/[characterId]/draw", () => {
  it("marks the member drawing, answers, and has the sheet on the script once the drawing is done", async () => {
    const { id, fox } = await story(caller!.id)
    const response = await ask(id, fox)
    expect(response.status).toBe(202)
    expect(await response.json()).toEqual({ ok: true, characterId: fox })

    await Promise.all(afterwards)
    const [drawn] = (await getScript(db(), caller!.id, id))!.look.characters
    expect(drawn.sheetStatus).toBe("drawn")
    expect(drawn.sheet).toMatchObject({ mime: "image/png", bytes: 64, filename: "the-fox.png" })
    expect(s3.objects.size).toBe(1)
  })

  it("records a drawing that gave no picture, for the creator to read", async () => {
    const { id, fox } = await story(caller!.id)
    model = draws([])
    expect((await ask(id, fox)).status).toBe(202)
    await Promise.all(afterwards)
    const [failed] = (await getScript(db(), caller!.id, id))!.look.characters
    expect(failed).toMatchObject({ sheetStatus: "failed", errorMessage: expect.stringContaining("without a picture") })
  })

  it("refuses before the look is approved, while the member is drawing, for a member that is not there, and with no picture model", async () => {
    const open = await story(caller!.id, false)
    const refused = await ask(open.id, open.fox)
    expect(refused.status).toBe(422)
    expect(await refused.json()).toMatchObject({ error: "refused", message: expect.stringContaining("Approve the look first") })

    const { id, fox } = await story(caller!.id)
    model = draws([png()])
    expect((await ask(id, fox)).status).toBe(202)
    expect((await ask(id, fox)).status).toBe(422)
    await Promise.all(afterwards)

    expect((await ask(id, "00000000-0000-4000-8000-000000000000")).status).toBe(422)
    expect((await ask(id, "not-an-id")).status).toBe(400)

    model = new ModelNotConfigured("No picture model.")
    expect((await ask(id, fox)).status).toBe(503)

    caller = null
    expect((await ask(id, fox)).status).toBe(401)
  })
})
