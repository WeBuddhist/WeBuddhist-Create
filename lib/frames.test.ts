import { eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import {
  approveLook,
  deleteScript,
  finishBrief,
  finishScript,
  getScript,
  saveScript,
  shareScript,
  startFromBrief,
  startScript,
} from "@/lib/scripts"
import { finishSheet, proposeCast, startSheet } from "@/lib/cast"
import { OutOfCredits } from "@/lib/credits"
import { PRICES } from "@/lib/credits/rules"
import { db } from "@/lib/db"
import { mediaAssets, users } from "@/lib/db/schema"
import { failFrame, finishFrame, keepFramesWaiting, FrameError, notePrompt, referenceSheets, removeFrame, startFrames } from "@/lib/frames"
import { cleanUpMedia } from "@/lib/media"
import { MAX_IMAGES_PER_DAY, MAX_REFERENCE_SHEETS, type Brief } from "@/lib/script/rules"
import { resetStorage } from "@/lib/storage"
import { findOrCreateUser } from "@/lib/users"
import { creditsLeft, setCredits } from "@/tests/credits"
import { startFakeS3 } from "@/tests/fake-s3"

/* The storyboard of a story: frames opened, drawn, failed, drawn again,
   gone stale, removed, against a stand-in for S3. The agents are stood in
   for by their results. */

let s3: Awaited<ReturnType<typeof startFakeS3>>
let tenzin: string
let pema: string
const now = new Date("2026-12-15T10:00:00Z")
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)

const brief: Brief = {
  meaning: "A fox learns that a kept promise is worth more than a quick meal.",
  character: "A young fox who wants to be trusted.",
  setting: "A farm, late summer.",
  beats: { hook: "a", conflict: "b", journey: "c", turningPoint: "d", transformation: "e", lesson: "f" },
  teaching: "Generosity.",
}
const proposal = {
  style: "Gouache on rough paper, soft edges, warm evening light.",
  palette: "Ochre, rust, deep indigo.",
  cast: [
    { name: "The fox", role: "character" as const, description: "A young fox, rust-red.", features: "A notch in the left ear." },
    { name: "The henhouse", role: "place" as const, description: "A low wooden hut.", features: "Three steps to its door." },
    { name: "The bowl", role: "prop" as const, description: "A clay bowl.", features: "" },
  ],
}
const body = [
  "# The fox who waited",
  "[Visual: the fox at the door of the henhouse at dusk]\n[Audio: crickets]\nThe fox came to the henhouse as the light went.",
  "[Visual: the hen on the top step]\nThe hen asked it to wait.",
  "[Visual: a clay bowl of fallen apples]\nIt waited, and was fed from the bowl.",
].join("\n\n")

const png = (size = 64) => {
  const bytes = new Uint8Array(size)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  new DataView(bytes.buffer).setUint32(16, 1920)
  new DataView(bytes.buffer).setUint32(20, 1080)
  return bytes
}
const picture = (size = 64) => ({ bytes: png(size), mime: "image/png", filename: "scene.png" })

/** A finished story of `userId`'s with its look approved; `sheets` of its members drawn. */
async function story(userId: string, { approve = true, sheets = 0 } = {}) {
  const id = await startScript(db(), userId, { prompt: "a story about a fox", durationSeconds: 120 }, now)
  await finishBrief(db(), id, { brief, passages: [], model: "test:model", usage: {} }, now)
  await startFromBrief(db(), userId, id, brief, now)
  await finishScript(
    db(),
    id,
    { title: "The fox who waited", body, language: "en", sources: [], tags: [], model: "test:model", usage: {} },
    now,
  )
  await proposeCast(db(), userId, id, proposal, now)
  if (!approve) return id
  await approveLook(db(), userId, id, now)
  const members = (await getScript(db(), userId, id, now))!.look.characters
  for (const member of members.slice(0, sheets)) {
    await startSheet(db(), userId, id, member.id, now)
    await finishSheet(db(), userId, member.id, { ...picture(), filename: `${member.name}.png` }, now)
  }
  return id
}
const framesOf = async (userId: string, id: string, at = now) => (await getScript(db(), userId, id, at))!.frames

beforeAll(async () => {
  s3 = await startFakeS3()
  s3.use()
  resetStorage()
})
afterAll(async () => {
  await s3.stop()
  await db().$client.end()
})
beforeEach(async () => {
  await db().delete(users)
  s3.objects.clear()
  tenzin = (await findOrCreateUser(db(), { uid: "uid-tenzin", email: "tenzin@example.com", name: "Tenzin", picture: null })).id
  pema = (await findOrCreateUser(db(), { uid: "uid-pema", email: "pema@example.com", name: "Pema", picture: null })).id
})

describe("starting the frames", () => {
  it("opens a frame per scene asked for, with the look and the cast in each scene with their sheets", async () => {
    const id = await story(tenzin, { sheets: 2 })
    const jobs = await startFrames(db(), tenzin, id, [1, 3], later(1))
    expect(jobs.map((job) => job.scene.index)).toEqual([1, 3])
    expect(jobs[0].look).toEqual({ style: proposal.style, palette: proposal.palette, format: "16:9" })
    expect(jobs[0].cast.map((member) => [member.name, member.sheetKey !== null])).toEqual([
      ["The fox", true],
      ["The henhouse", true],
    ])
    expect(jobs[1].cast.map((member) => [member.name, member.sheetKey])).toEqual([["The bowl", null]])

    const frames = await framesOf(tenzin, id, later(1))
    expect(frames.map((frame) => [frame.sceneIndex, frame.status, frame.stale])).toEqual([
      [1, "drawing", false],
      [3, "drawing", false],
    ])
    expect(frames[0].cue).toBe("the fox at the door of the henhouse at dusk")

    // The sheets are read from the bucket for the drawing, by name.
    const sheets = await referenceSheets(jobs[0])
    expect(sheets.map((sheet) => sheet.name)).toEqual(["The fox", "The henhouse"])
    expect(sheets[0].bytes).toHaveLength(64)
    expect(await referenceSheets(jobs[1])).toEqual([])
  })

  it("opens every scene when none are named, and skips a scene being drawn", async () => {
    const id = await story(tenzin)
    await startFrames(db(), tenzin, id, [2], later(1))
    const jobs = await startFrames(db(), tenzin, id, null, later(1))
    expect(jobs.map((job) => job.scene.index)).toEqual([1, 3])
    await expect(startFrames(db(), tenzin, id, [2], later(1))).rejects.toThrow(/being drawn/)
    await expect(startFrames(db(), tenzin, id, null, later(1))).rejects.toThrow(/being drawn already/)
  })

  it("waits for the look to be approved, and knows a script that is not the creator's, or a scene that is not there", async () => {
    const open = await story(tenzin, { approve: false })
    await expect(startFrames(db(), tenzin, open, null)).rejects.toThrow(/Approve the look first/)
    const id = await story(tenzin)
    await expect(startFrames(db(), pema, id, null)).rejects.toThrow(FrameError)
    await expect(startFrames(db(), tenzin, id, [9])).rejects.toThrow(/not in the script any more/)
  })

  it("gives the model no more than the limit of sheets", async () => {
    const id = await story(tenzin, { sheets: 3 })
    const crowded = body.replace("[Visual: the fox at the door of the henhouse at dusk]", "[Visual: the fox, the henhouse and the bowl]")
    await saveScript(db(), tenzin, id, { title: "The fox who waited", body: crowded }, later(1))
    const [first] = await startFrames(db(), tenzin, id, [1], later(2))
    expect(first.cast.length).toBeLessThanOrEqual(MAX_REFERENCE_SHEETS)
    expect(first.cast.map((member) => member.name)).toEqual(["The fox", "The henhouse", "The bowl"])
  })

  it("takes a frame's credits for each scene, or opens none when the creator cannot pay for them all", async () => {
    const id = await story(tenzin)
    await setCredits(tenzin, PRICES.frame * 3 - 1)
    await expect(startFrames(db(), tenzin, id, null, later(1))).rejects.toThrow(OutOfCredits)
    expect(await framesOf(tenzin, id, later(1))).toEqual([])
    expect(await creditsLeft(tenzin)).toBe(PRICES.frame * 3 - 1)

    const [first, second] = await startFrames(db(), tenzin, id, [1, 2], later(1))
    expect(await creditsLeft(tenzin)).toBe(PRICES.frame - 1)
    // One is drawn and one is not: the one that failed gives its credits back.
    await finishFrame(db(), tenzin, first.frameId, picture(), "p", later(2))
    await failFrame(db(), second.frameId, "The picture model answered without a picture.", later(2))
    expect(await creditsLeft(tenzin)).toBe(PRICES.frame * 2 - 1)
  })

  it("stops at the day's limit of pictures, counting the scenes asked for and those being drawn", async () => {
    // A day's pictures are more than a new creator's credits draw: this one has no limit.
    await db().update(users).set({ creditsUnlimited: true }).where(eq(users.id, tenzin))
    const id = await story(tenzin)
    for (let index = 0; index < MAX_IMAGES_PER_DAY - 1; index++) {
      const [job] = await startFrames(db(), tenzin, id, [1], later(index))
      await finishFrame(db(), tenzin, job.frameId, picture(), "p", later(index))
    }
    await expect(startFrames(db(), tenzin, id, null, later(MAX_IMAGES_PER_DAY))).rejects.toThrow(/1 is left/)
    await expect(startFrames(db(), tenzin, id, [2], later(MAX_IMAGES_PER_DAY))).resolves.toHaveLength(1)
    await expect(startFrames(db(), tenzin, id, [3], later(MAX_IMAGES_PER_DAY))).rejects.toThrow(/most the studio can draw/)
  })
})

describe("a frame", () => {
  it("is drawn, stored and shown with its prompt; drawn again, the earlier one is kept", async () => {
    const id = await story(tenzin)
    const [job] = await startFrames(db(), tenzin, id, [2], later(1))
    await notePrompt(db(), job.frameId, "A first draft of the prompt.", later(1))
    expect((await framesOf(tenzin, id, later(1)))[0].prompt).toBe("A first draft of the prompt.")

    expect(await finishFrame(db(), tenzin, job.frameId, picture(), "The hen on the top step, from below.", later(2))).toBe(true)
    let [drawn] = await framesOf(tenzin, id, later(2))
    expect(drawn).toMatchObject({
      sceneIndex: 2,
      status: "drawn",
      stale: false,
      prompt: "The hen on the top step, from below.",
      errorMessage: null,
    })
    expect(drawn.picture).toMatchObject({ kind: "image", mime: "image/png", width: 1920, height: 1080, filename: "scene.png" })
    expect(drawn.picture?.url).toContain("X-Amz-Signature")
    expect(await finishFrame(db(), tenzin, job.frameId, picture(), "again", later(3))).toBe(false)

    const [again] = await startFrames(db(), tenzin, id, [2], later(4))
    await finishFrame(db(), tenzin, again.frameId, picture(80), "p2", later(5))
    const frames = await framesOf(tenzin, id, later(5))
    expect(frames.map((frame) => frame.picture?.bytes)).toEqual([80, 64])
    ;[drawn] = frames
    expect(drawn.id).toBe(again.frameId)
    expect(s3.objects.size).toBe(2)
  })

  it("records why it was not drawn, and reads as failed when its drawing never reported back", async () => {
    const id = await story(tenzin)
    const [job] = await startFrames(db(), tenzin, id, [1], later(1))
    expect(await failFrame(db(), job.frameId, "The picture model answered without a picture.", later(2))).toBe(true)
    expect((await framesOf(tenzin, id, later(2)))[0]).toMatchObject({
      status: "failed",
      errorMessage: "The picture model answered without a picture.",
    })
    expect(await failFrame(db(), job.frameId, "again", later(3))).toBe(false)

    const [silent] = await startFrames(db(), tenzin, id, [2], later(3))
    expect((await framesOf(tenzin, id, later(9))).find((frame) => frame.id === silent.frameId)).toMatchObject({
      status: "failed",
      errorMessage: expect.stringContaining("interrupted"),
    })
    // The scene can be drawn again, and the late picture is kept all the same.
    await expect(startFrames(db(), tenzin, id, [2], later(9))).resolves.toHaveLength(1)
    expect(await finishFrame(db(), tenzin, silent.frameId, picture(), "late", later(10))).toBe(true)
  })

  it("is not taken for lost while it waits its turn", async () => {
    const id = await story(tenzin)
    const [first, second] = await startFrames(db(), tenzin, id, [1, 2], later(0))
    await failFrame(db(), first.frameId, "The picture model answered without a picture.", later(1))
    await keepFramesWaiting(db(), [first.frameId, second.frameId], later(4))
    const frames = await framesOf(tenzin, id, later(8))
    expect(frames.map((frame) => [frame.sceneIndex, frame.status])).toEqual([
      [1, "failed"],
      [2, "drawing"],
    ])
    await expect(startFrames(db(), tenzin, id, [2], later(8))).rejects.toThrow("being drawn")
    expect((await framesOf(tenzin, id, later(10)))[1].status).toBe("failed")
  })

  it("goes stale when the scene's direction changes, or the scene is gone", async () => {
    const id = await story(tenzin)
    const jobs = await startFrames(db(), tenzin, id, null, later(1))
    for (const job of jobs) await finishFrame(db(), tenzin, job.frameId, picture(), "p", later(2))
    expect((await framesOf(tenzin, id, later(2))).every((frame) => !frame.stale)).toBe(true)

    const edited = body
      .replace("[Visual: the hen on the top step]", "[Visual: the hen in the doorway]")
      .replace(/\n\n\[Visual: a clay bowl[^]*$/, "")
    await saveScript(db(), tenzin, id, { title: "The fox who waited", body: edited }, later(3))
    const frames = await framesOf(tenzin, id, later(3))
    expect(frames.map((frame) => [frame.sceneIndex, frame.stale])).toEqual([
      [1, false],
      [2, true],
      [3, true],
    ])
  })

  it("is removed with its picture, unless it is being drawn, and only by the owner", async () => {
    const id = await story(tenzin)
    const [job] = await startFrames(db(), tenzin, id, [1], later(1))
    await removeFrame(db(), tenzin, id, job.frameId)
    expect(await framesOf(tenzin, id, later(1))).toHaveLength(1)
    await finishFrame(db(), tenzin, job.frameId, picture(), "p", later(2))
    await expect(removeFrame(db(), pema, id, job.frameId)).rejects.toThrow(FrameError)
    await removeFrame(db(), tenzin, id, job.frameId)
    expect(await framesOf(tenzin, id, later(2))).toEqual([])
    expect(s3.objects.size).toBe(0)
    expect(await db().select().from(mediaAssets)).toEqual([])
  })

  it("goes with its script, and is spared by the clean-up while it is kept", async () => {
    const id = await story(tenzin)
    const jobs = await startFrames(db(), tenzin, id, null, later(1))
    for (const job of jobs) await finishFrame(db(), tenzin, job.frameId, picture(), "p", later(2))
    expect(s3.objects.size).toBe(3)
    expect(await cleanUpMedia(db(), later(60 * 48))).toBe(0)
    expect(s3.objects.size).toBe(3)
    await deleteScript(db(), tenzin, id)
    expect(s3.objects.size).toBe(0)
    expect(await db().select().from(mediaAssets)).toEqual([])
  })

  it("is read with a shared script by anyone, and written by nobody else", async () => {
    const id = await story(tenzin)
    const [job] = await startFrames(db(), tenzin, id, [1], later(1))
    await finishFrame(db(), tenzin, job.frameId, picture(), "p", later(2))
    await shareScript(db(), tenzin, id, ["fox"], later(2))
    const theirs = (await getScript(db(), pema, id, later(2)))!
    expect(theirs.frames).toHaveLength(1)
    expect(theirs.frames[0].picture?.url).toContain("X-Amz-Signature")
    await expect(startFrames(db(), pema, id, [2], later(2))).rejects.toThrow(FrameError)
  })
})
