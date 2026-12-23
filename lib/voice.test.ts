import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import {
  chooseVoice,
  deleteScript,
  finishBrief,
  finishScript,
  getScript,
  saveScript,
  ScriptError,
  shareScript,
  startFromBrief,
  startScript,
} from "@/lib/scripts"
import { OutOfCredits } from "@/lib/credits"
import { PRICES } from "@/lib/credits/rules"
import { db } from "@/lib/db"
import { mediaAssets, users } from "@/lib/db/schema"
import { cleanUpMedia } from "@/lib/media"
import { MAX_CLIPS_PER_DAY, MAX_NARRATION_LENGTH, measuredDurations, scenes, type Brief } from "@/lib/script/rules"
import { resetStorage } from "@/lib/storage"
import { findOrCreateUser } from "@/lib/users"
import { failClip, finishClip, keepClipsWaiting, narrationOf, removeClip, startClips, VoiceError } from "@/lib/voice"
import { creditsLeft, setCredits } from "@/tests/credits"
import { startFakeS3 } from "@/tests/fake-s3"
import { wav } from "@/tests/wav"

/* The voice-over of a story: clips opened, recorded, failed, recorded
   again, gone stale, removed, against a stand-in for S3. The voice agent
   is stood in for by its result. */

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
const body = [
  "# The fox who waited",
  "[Visual: the fox at the door of the henhouse at dusk]\n[Audio: crickets]\nThe fox came to the henhouse as the light went. [[p1]]",
  "[Visual: the hen on the top step]\nThe hen asked it to wait.",
  "[Visual: a clay bowl of fallen apples]\nIt waited, and was fed from the bowl.",
].join("\n\n")

const sound = (ms = 2_000, filename = "scene.wav") => ({ bytes: wav(ms), mime: "audio/wav", filename, durationMs: ms })

/** A finished story of `userId`'s. */
async function story(userId: string, text = body) {
  const id = await startScript(db(), userId, { prompt: "a story about a fox", durationSeconds: 120 }, now)
  await finishBrief(db(), id, { brief, passages: [], model: "test:model", usage: {} }, now)
  await startFromBrief(db(), userId, id, brief, now)
  await finishScript(
    db(),
    id,
    { title: "The fox who waited", body: text, language: "en", sources: [], tags: [], model: "test:model", usage: {} },
    now,
  )
  return id
}
const clipsOf = async (userId: string, id: string, at = now) => (await getScript(db(), userId, id, at))!.audio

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

describe("the words of a scene", () => {
  it("are plain, on one line, without cues or marks", () => {
    const [first] = scenes(body)
    expect(narrationOf(first)).toBe("The fox who waited The fox came to the henhouse as the light went.")
  })
})

describe("starting the clips", () => {
  it("opens a clip per scene asked for, with the scene's plain words, the script's language and its voice", async () => {
    const id = await story(tenzin)
    const jobs = await startClips(db(), tenzin, id, [1, 3], later(1))
    expect(jobs.map((job) => [job.sceneIndex, job.text, job.language, job.voice])).toEqual([
      [1, "The fox who waited The fox came to the henhouse as the light went.", "en", "Kore"],
      [3, "It waited, and was fed from the bowl.", "en", "Kore"],
    ])
    const clips = await clipsOf(tenzin, id, later(1))
    expect(clips.map((clip) => [clip.sceneIndex, clip.status, clip.stale, clip.voice])).toEqual([
      [1, "recording", false, "Kore"],
      [3, "recording", false, "Kore"],
    ])
  })

  it("opens every scene when none are named, and skips a scene being recorded", async () => {
    const id = await story(tenzin)
    await startClips(db(), tenzin, id, [2], later(1))
    const jobs = await startClips(db(), tenzin, id, null, later(1))
    expect(jobs.map((job) => job.sceneIndex)).toEqual([1, 3])
    await expect(startClips(db(), tenzin, id, [2], later(1))).rejects.toThrow(/being recorded/)
    await expect(startClips(db(), tenzin, id, null, later(1))).rejects.toThrow(/being recorded already/)
  })

  it("knows a script that is not the creator's, a scene that is not there, and a scene too long to read at once", async () => {
    const id = await story(tenzin)
    await expect(startClips(db(), pema, id, null)).rejects.toThrow(VoiceError)
    await expect(startClips(db(), tenzin, id, [9])).rejects.toThrow(/not in the script any more/)
    const long = await story(tenzin, `# Long\n\n${"word ".repeat(MAX_NARRATION_LENGTH / 4)}`)
    await expect(startClips(db(), tenzin, long, null)).rejects.toThrow(/too long to read in one recording/)
  })

  it("reads in the voice chosen for the story, which only its owner chooses from the list", async () => {
    const id = await story(tenzin)
    await chooseVoice(db(), tenzin, id, "Puck", later(1))
    expect((await getScript(db(), tenzin, id, later(1)))!.voice).toBe("Puck")
    const [job] = await startClips(db(), tenzin, id, [1], later(1))
    expect(job.voice).toBe("Puck")
    await expect(chooseVoice(db(), tenzin, id, "Marvin", later(1))).rejects.toThrow(ScriptError)
    await expect(chooseVoice(db(), pema, id, "Kore", later(1))).rejects.toThrow(ScriptError)
  })

  it("takes a recording's credit for each scene, gives back a failed one's, and opens none the creator cannot pay for", async () => {
    const id = await story(tenzin)
    await setCredits(tenzin, PRICES.recording * 2)
    await expect(startClips(db(), tenzin, id, null, later(1))).rejects.toThrow(OutOfCredits)
    expect(await clipsOf(tenzin, id, later(1))).toEqual([])

    const [first, second] = await startClips(db(), tenzin, id, [1, 2], later(1))
    expect(await creditsLeft(tenzin)).toBe(0)
    await finishClip(db(), tenzin, first.clipId, sound(), later(2))
    await failClip(db(), second.clipId, "The voice model answered without sound.", later(2))
    expect(await creditsLeft(tenzin)).toBe(PRICES.recording)
  })

  it("stops at the day's limit of clips, counting the scenes asked for and those being recorded", async () => {
    const id = await story(tenzin)
    for (let index = 0; index < MAX_CLIPS_PER_DAY - 1; index++) {
      const [job] = await startClips(db(), tenzin, id, [1], later(index))
      await finishClip(db(), tenzin, job.clipId, sound(), later(index))
    }
    await expect(startClips(db(), tenzin, id, null, later(MAX_CLIPS_PER_DAY))).rejects.toThrow(/1 is left/)
    await expect(startClips(db(), tenzin, id, [2], later(MAX_CLIPS_PER_DAY))).resolves.toHaveLength(1)
    await expect(startClips(db(), tenzin, id, [3], later(MAX_CLIPS_PER_DAY))).rejects.toThrow(/most the studio can record/)
  })
})

describe("a clip", () => {
  it("is recorded, stored with its length and heard; recorded again, the earlier one is kept", async () => {
    const id = await story(tenzin)
    const [job] = await startClips(db(), tenzin, id, [2], later(1))
    expect(await finishClip(db(), tenzin, job.clipId, sound(3_250, "scene-2.wav"), later(2))).toBe(true)
    let [recorded] = await clipsOf(tenzin, id, later(2))
    expect(recorded).toMatchObject({ sceneIndex: 2, status: "recorded", stale: false, durationMs: 3_250, errorMessage: null })
    expect(recorded.sound).toMatchObject({ kind: "audio", mime: "audio/wav", durationMs: 3_250, filename: "scene-2.wav" })
    expect(recorded.sound?.url).toContain("X-Amz-Signature")
    expect(await finishClip(db(), tenzin, job.clipId, sound(), later(3))).toBe(false)

    const [again] = await startClips(db(), tenzin, id, [2], later(4))
    await finishClip(db(), tenzin, again.clipId, sound(4_000), later(5))
    const clips = await clipsOf(tenzin, id, later(5))
    expect(clips.map((clip) => clip.durationMs)).toEqual([4_000, 3_250])
    ;[recorded] = clips
    expect(recorded.id).toBe(again.clipId)
    expect(s3.objects.size).toBe(2)
  })

  it("records why it was not recorded, and reads as failed when its recording never reported back", async () => {
    const id = await story(tenzin)
    const [job] = await startClips(db(), tenzin, id, [1], later(1))
    expect(await failClip(db(), job.clipId, "The voice model answered without sound.", later(2))).toBe(true)
    expect((await clipsOf(tenzin, id, later(2)))[0]).toMatchObject({
      status: "failed",
      errorMessage: "The voice model answered without sound.",
    })
    expect(await failClip(db(), job.clipId, "again", later(3))).toBe(false)

    const [silent] = await startClips(db(), tenzin, id, [2], later(3))
    expect((await clipsOf(tenzin, id, later(9))).find((clip) => clip.id === silent.clipId)).toMatchObject({
      status: "failed",
      errorMessage: expect.stringContaining("interrupted"),
    })
    // The scene can be recorded again, and the late sound is kept all the same.
    await expect(startClips(db(), tenzin, id, [2], later(9))).resolves.toHaveLength(1)
    expect(await finishClip(db(), tenzin, silent.clipId, sound(), later(10))).toBe(true)
  })

  it("is not taken for lost while it waits its turn", async () => {
    const id = await story(tenzin)
    const [first, second] = await startClips(db(), tenzin, id, [1, 2], later(0))
    await failClip(db(), first.clipId, "The voice model answered without sound.", later(1))
    await keepClipsWaiting(db(), [first.clipId, second.clipId], later(4))
    const clips = await clipsOf(tenzin, id, later(8))
    expect(clips.map((clip) => [clip.sceneIndex, clip.status])).toEqual([
      [1, "failed"],
      [2, "recording"],
    ])
    await expect(startClips(db(), tenzin, id, [2], later(8))).rejects.toThrow("being recorded")
    expect((await clipsOf(tenzin, id, later(10)))[1].status).toBe("failed")
  })

  it("times the scenes once every one is recorded, and goes stale when the words change or the scene is gone", async () => {
    const id = await story(tenzin)
    const jobs = await startClips(db(), tenzin, id, null, later(1))
    for (const job of jobs) await finishClip(db(), tenzin, job.clipId, sound(1_000 * job.sceneIndex), later(2))
    let clips = await clipsOf(tenzin, id, later(2))
    expect(clips.every((clip) => !clip.stale)).toBe(true)
    const durations = measuredDurations(clips, 3)
    expect(durations).toEqual([1_000, 2_000, 3_000])
    expect(scenes(body, durations).map((scene) => [scene.startSeconds, scene.endSeconds, scene.measured])).toEqual([
      [0, 1, true],
      [1, 3, true],
      [3, 6, true],
    ])

    const edited = body
      .replace("The hen asked it to wait.", "The hen asked it to wait a while.")
      .replace(/\n\n\[Visual: a clay bowl[^]*$/, "")
    await saveScript(db(), tenzin, id, { title: "The fox who waited", body: edited }, later(3))
    clips = await clipsOf(tenzin, id, later(3))
    expect(clips.map((clip) => [clip.sceneIndex, clip.stale])).toEqual([
      [1, false],
      [2, true],
      [3, true],
    ])
    // Scene 2's clip is of other words now, so the times go back to the word count.
    expect(measuredDurations(clips, 2)).toEqual([1_000, null])
    expect(scenes(edited, measuredDurations(clips, 2)).every((scene) => !scene.measured)).toBe(true)
  })

  it("is removed with its sound, unless it is being recorded, and only by the owner", async () => {
    const id = await story(tenzin)
    const [job] = await startClips(db(), tenzin, id, [1], later(1))
    await removeClip(db(), tenzin, id, job.clipId)
    expect(await clipsOf(tenzin, id, later(1))).toHaveLength(1)
    await finishClip(db(), tenzin, job.clipId, sound(), later(2))
    await expect(removeClip(db(), pema, id, job.clipId)).rejects.toThrow(VoiceError)
    await removeClip(db(), tenzin, id, job.clipId)
    expect(await clipsOf(tenzin, id, later(2))).toEqual([])
    expect(s3.objects.size).toBe(0)
    expect(await db().select().from(mediaAssets)).toEqual([])
  })

  it("goes with its script, and is spared by the clean-up while it is kept", async () => {
    const id = await story(tenzin)
    const jobs = await startClips(db(), tenzin, id, null, later(1))
    for (const job of jobs) await finishClip(db(), tenzin, job.clipId, sound(), later(2))
    expect(s3.objects.size).toBe(3)
    expect(await cleanUpMedia(db(), later(60 * 48))).toBe(0)
    expect(s3.objects.size).toBe(3)
    await deleteScript(db(), tenzin, id)
    expect(s3.objects.size).toBe(0)
    expect(await db().select().from(mediaAssets)).toEqual([])
  })

  it("is heard with a shared script by anyone, and recorded by nobody else", async () => {
    const id = await story(tenzin)
    const [job] = await startClips(db(), tenzin, id, [1], later(1))
    await finishClip(db(), tenzin, job.clipId, sound(), later(2))
    await shareScript(db(), tenzin, id, ["fox"], later(2))
    const theirs = (await getScript(db(), pema, id, later(2)))!
    expect(theirs.audio).toHaveLength(1)
    expect(theirs.audio[0].sound?.url).toContain("X-Amz-Signature")
    await expect(startClips(db(), pema, id, [2], later(2))).rejects.toThrow(VoiceError)
  })
})
