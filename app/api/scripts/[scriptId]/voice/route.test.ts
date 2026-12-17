import { MockSpeechModelV4 } from "ai/test"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { ModelNotConfigured } from "@/lib/script/model"
import type { Brief } from "@/lib/script/rules"
import { chooseVoice, finishBrief, finishScript, getScript, startFromBrief, startScript } from "@/lib/scripts"
import { resetStorage } from "@/lib/storage"
import { findOrCreateUser } from "@/lib/users"
import { startFakeS3 } from "@/tests/fake-s3"
import { wav } from "@/tests/wav"

import { POST } from "./route"

/* The route from the outside: the clips are opened at once, the voice
   model (which says what the test tells it to) reads after the answer,
   a few scenes at a time, and the clips are on the script when the page
   next asks. */

let caller: CurrentUser | null
let reader: MockSpeechModelV4 | Error
let afterwards: Promise<unknown>[]
let s3: Awaited<ReturnType<typeof startFakeS3>>
let read: unknown[]

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => caller }))
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => afterwards.push(work()) }))
vi.mock("@/lib/script/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/script/model")>()),
  speechModel: () => {
    if (reader instanceof Error) throw reader
    return { name: "test:voice", model: reader }
  },
}))

const reads = (audio: Uint8Array) =>
  new MockSpeechModelV4({
    doGenerate: async (options) => {
      read.push({ text: options.text, voice: options.voice, language: options.language })
      return { audio, warnings: [], response: { timestamp: new Date(), modelId: "test", headers: {} } }
    },
  })
/** A voice that does not answer until `count` scenes have been asked for together. */
const readsTogether = (count: number) => {
  let asked = 0
  let go: () => void
  const all = new Promise<void>((resolve) => (go = resolve))
  return new MockSpeechModelV4({
    doGenerate: async () => {
      if (++asked === count) go()
      await all
      return { audio: wav(1_500), warnings: [], response: { timestamp: new Date(), modelId: "test", headers: {} } }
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

const ask = (scriptId: string, body?: unknown) =>
  POST(
    new Request(`http://localhost/api/scripts/${scriptId}/voice`, {
      method: "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ scriptId }) },
  )

/** A finished two-scene story. */
async function story(userId: string) {
  const id = await startScript(db(), userId, { prompt: "a story about a fox", durationSeconds: 120 })
  await finishBrief(db(), id, { brief, passages: [], model: "test:model", usage: {} })
  await startFromBrief(db(), userId, id, brief)
  await finishScript(db(), id, {
    title: "The fox",
    body: "# The fox\n\n[Visual: the fox at the henhouse]\nIt came. [[p1]]\n\n[Visual: an empty yard]\nIt waited.",
    language: "bo",
    sources: [],
    tags: [],
    model: "test:model",
    usage: {},
  })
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
  reader = reads(wav(1_500))
  read = []
  afterwards = []
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await s3.stop()
  await db().$client.end()
})

describe("POST /api/scripts/[scriptId]/voice", () => {
  it("opens every scene, answers, and has the clips recorded in the story's voice when the page next asks", async () => {
    const id = await story(caller!.id)
    await chooseVoice(db(), caller!.id, id, "Sulafat")
    const response = await ask(id)
    expect(response.status).toBe(202)
    expect(await response.json()).toMatchObject({ ok: true, clips: [{ sceneIndex: 1 }, { sceneIndex: 2 }] })

    await Promise.all(afterwards)
    const clips = (await getScript(db(), caller!.id, id))!.audio
    expect(clips.map((clip) => [clip.sceneIndex, clip.status, clip.durationMs, clip.voice])).toEqual([
      [1, "recorded", 1_500, "Sulafat"],
      [2, "recorded", 1_500, "Sulafat"],
    ])
    expect(clips[0].sound).toMatchObject({ kind: "audio", mime: "audio/wav", filename: "scene-1.wav", durationMs: 1_500 })
    // The words go plain, without their marks, in the script's language.
    expect(read).toEqual([
      { text: "The fox It came.", voice: "Sulafat", language: "bo" },
      { text: "It waited.", voice: "Sulafat", language: "bo" },
    ])
    expect(s3.objects.size).toBe(2)
  })

  it("reads scenes at the same time", async () => {
    const id = await story(caller!.id)
    reader = readsTogether(2)
    await ask(id)
    await Promise.all(afterwards)
    expect((await getScript(db(), caller!.id, id))!.audio.map((clip) => clip.status)).toEqual(["recorded", "recorded"])
  })

  it("records the scenes named, and records a reading that gave no sound", async () => {
    const id = await story(caller!.id)
    reader = reads(new Uint8Array())
    expect((await ask(id, { scenes: [2] })).status).toBe(202)
    await Promise.all(afterwards)
    const [failed] = (await getScript(db(), caller!.id, id))!.audio
    expect(failed).toMatchObject({ sceneIndex: 2, status: "failed", errorMessage: expect.stringContaining("without sound") })
  })

  it("refuses a scene not in the script, a scene being recorded, someone else's script, and a deployment without the model", async () => {
    const id = await story(caller!.id)
    expect((await ask(id, { scenes: [7] })).status).toBe(422)
    expect((await ask(id, { scenes: [] })).status).toBe(400)
    expect((await ask(id, { scenes: [1] })).status).toBe(202)
    const refused = await ask(id, { scenes: [1] })
    expect(refused.status).toBe(422)
    expect(await refused.json()).toMatchObject({ error: "refused", message: expect.stringContaining("being recorded") })
    await Promise.all(afterwards)

    const other = await findOrCreateUser(db(), { uid: "uid-pema", email: "pema@example.com", name: "Pema", picture: null })
    caller = { id: other.id, email: other.email, name: other.name, picture: null, timezone: null }
    expect((await ask(id)).status).toBe(422)

    reader = new ModelNotConfigured("No voice model.")
    expect((await ask(id)).status).toBe(503)

    expect((await ask("not-an-id")).status).toBe(400)
    caller = null
    expect((await ask(id)).status).toBe(401)
  })
})
