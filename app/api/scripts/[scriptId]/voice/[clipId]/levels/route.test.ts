import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { finishBrief, finishScript, shareScript, startFromBrief, startScript } from "@/lib/scripts"
import { resetStorage } from "@/lib/storage"
import { findOrCreateUser } from "@/lib/users"
import { finishClip, startClips } from "@/lib/voice"
import { startFakeS3 } from "@/tests/fake-s3"
import { wav } from "@/tests/wav"

import { GET } from "./route"

/* A clip's loudness, from the outside: for whoever can open the script,
   and nobody else. How it is measured is in lib/media-sniff.test.ts. */

let caller: CurrentUser | null
let s3: Awaited<ReturnType<typeof startFakeS3>>

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => caller }))

async function person(name: string): Promise<CurrentUser> {
  const user = await findOrCreateUser(db(), { uid: `uid-${name}`, email: `${name}@example.com`, name, picture: null })
  return { id: user.id, email: user.email, name: user.name, picture: null, timezone: null }
}

const ask = (scriptId: string, clipId: string) => GET(new Request("http://localhost/"), { params: Promise.resolve({ scriptId, clipId }) })

beforeAll(async () => {
  s3 = await startFakeS3()
  s3.use()
  resetStorage()
})
beforeEach(async () => {
  await db().delete(users)
})
afterAll(async () => {
  await s3.stop()
  await db().$client.end()
})

describe("GET /api/scripts/[scriptId]/voice/[clipId]/levels", () => {
  it("answers whoever can open the script, once there is a sound", async () => {
    const tenzin = await person("tenzin")
    const pema = await person("pema")
    const brief = {
      meaning: "A promise is worth more than a meal.",
      character: "A young fox.",
      setting: "A farm.",
      beats: { hook: "a", conflict: "b", journey: "c", turningPoint: "d", transformation: "e", lesson: "f" },
      teaching: "Generosity.",
    }
    const id = await startScript(db(), tenzin.id, { prompt: "a story about a fox", durationSeconds: 120 })
    await finishBrief(db(), id, { brief, passages: [], model: "test:model", usage: {} })
    await startFromBrief(db(), tenzin.id, id, brief)
    await finishScript(db(), id, {
      title: "The fox",
      body: "[Visual: the fox at the henhouse]\nIt came.",
      language: "en",
      sources: [],
      tags: [],
      model: "test:model",
      usage: {},
    })
    const [{ clipId }] = await startClips(db(), tenzin.id, id, null)

    caller = tenzin
    expect((await ask(id, clipId)).status).toBe(404)
    await finishClip(db(), tenzin.id, clipId, { bytes: wav(1_000), mime: "audio/wav", filename: "scene-1.wav", durationMs: 1_000 })
    const response = await ask(id, clipId)
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toContain("private")
    expect((await response.json()).levels).toEqual(Array(160).fill(0))
    expect((await ask(id, "not-an-id")).status).toBe(400)

    caller = pema
    expect((await ask(id, clipId)).status).toBe(404)
    await shareScript(db(), tenzin.id, id, ["story"])
    expect((await ask(id, clipId)).status).toBe(200)

    caller = null
    expect((await ask(id, clipId)).status).toBe(401)
  })
})
