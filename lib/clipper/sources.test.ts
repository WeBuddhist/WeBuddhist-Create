import { eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { clipCues, cuesOf } from "@/lib/clipper/captions"
import {
  addClip,
  captionClip,
  keepClipFile,
  madeClip,
  moveClipEdge,
  openClipFile,
  removeClip,
  renameClip,
  shapeClip,
} from "@/lib/clipper/clips"
import { madeOf, MAX_PROPOSALS_PER_DAY, MAX_SOURCES_PER_DAY, sentences, type ClipView, type Word } from "@/lib/clipper/rules"
import {
  cleanUpSources,
  deleteSource,
  getSource,
  listSources,
  openSound,
  openSource,
  proposeAgain,
  reopenVideo,
  startListening,
  wordsOfSource,
} from "@/lib/clipper/sources"
import { runDueSources, runSource, type Services } from "@/lib/clipper/worker"
import { OutOfCredits } from "@/lib/credits"
import { PRICES, STARTING_CREDITS } from "@/lib/credits/rules"
import { db } from "@/lib/db"
import { clipperSources, mediaAssets, users } from "@/lib/db/schema"
import { completeUpload } from "@/lib/media"
import { createDraft, getPost, saveDraft } from "@/lib/posts"
import { RunError } from "@/lib/script/agents/run"
import { TranscriberBusy } from "@/lib/script/agents/transcribe"
import { resetStorage } from "@/lib/storage"
import { findOrCreateUser } from "@/lib/users"
import { creditsLeft, setCredits } from "@/tests/credits"
import { startFakeS3 } from "@/tests/fake-s3"

/* A video from the moment a creator brings it to the clips proposed for
   it, against a stand-in for S3 and services that say what the test tells
   them to. The test plays the browser: it sends the video and the sound
   to the addresses it is given. */

let s3: Awaited<ReturnType<typeof startFakeS3>>
let userId: string

const mp4 = (size = 4096) => {
  const bytes = Buffer.alloc(size)
  bytes.write("ftypisom", 4, "ascii")
  return bytes
}
const webm = (size = 2048) => {
  const bytes = Buffer.alloc(size)
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).copy(bytes)
  return bytes
}

/** A talk of `count` sentences of four words, six seconds each. */
function talk(count: number): Word[] {
  const words: Word[] = []
  for (let s = 0; s < count; s++) {
    for (const [w, text] of ["Sentence", "number", String(s + 1), "ends."].entries()) {
      words.push({ text, start: s * 6000 + w * 1500, end: s * 6000 + (w + 1) * 1500 - 50, language: "en" })
    }
  }
  return words
}

type Fake = Services & { heard: Buffer[]; asked: Parameters<Services["proposeClips"]>[0][] }

function services(over: Partial<Services> = {}, words = talk(60)): Fake {
  const fake: Fake = {
    heard: [],
    asked: [],
    transcribe: async (sound) => {
      fake.heard.push(Buffer.from(await new Response(await sound.stream()).arrayBuffer()))
      return { words, language: "en", usage: { inputTokens: 400 } }
    },
    proposeClips: async (input) => {
      fake.asked.push(input)
      return {
        picks: [
          { first: 3, last: 10, title: "On patience", reason: "A whole thought." },
          { first: 30, last: 38, title: "On anger", reason: "One story." },
          { first: 900, last: 905, title: "Not there", reason: "" },
        ],
        usage: { inputTokens: 900, outputTokens: 80, calls: 1 },
      }
    },
    transcriberName: () => "test:transcriber",
    modelName: () => "test:model",
    ...over,
  }
  return fake
}

const video = { filename: "patience_talk-2026.mp4", mime: "video/mp4", bytes: 4096, durationMs: 360_000, width: 1920, height: 1080 }

/** Brings a video as the browser does: the video up, the sound up, and the source handed over. */
async function bring(now = new Date(), { sendVideo = true } = {}) {
  const { sourceId, upload } = await openSource(db(), userId, video, now)
  if (upload.upload.type !== "single") throw new Error("expected one request")
  if (sendVideo) {
    await fetch(upload.upload.url, { method: "PUT", body: mp4() as BodyInit })
    await completeUpload(db(), userId, upload.assetId)
  }
  const sound = await openSound(db(), userId, sourceId, { mime: "audio/webm", bytes: 2048 })
  if (sound.upload.type !== "single") throw new Error("expected one request")
  await fetch(sound.upload.url, { method: "PUT", body: webm() as BodyInit })
  await completeUpload(db(), userId, sound.assetId)
  await startListening(db(), userId, sourceId, now)
  return sourceId
}

const row = async (sourceId: string) => (await db().select().from(clipperSources).where(eq(clipperSources.id, sourceId)))[0]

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
  userId = (await findOrCreateUser(db(), { uid: "google-oauth2|1", email: "tenzin@example.com", name: "Tenzin", picture: null })).id
})

describe("bringing a video", () => {
  it("is written down from its sound and has clips proposed, cut on the words", async () => {
    const fake = services()
    const sourceId = await bring()
    expect((await getSource(db(), userId, sourceId))!.status).toBe("listening")

    await runSource(db(), sourceId, fake)

    const source = (await getSource(db(), userId, sourceId))!
    expect(source).toMatchObject({
      status: "ready",
      title: "Patience talk 2026",
      language: "en",
      heard: true,
      message: null,
      durationMs: 360_000,
    })
    expect(source.video).toMatchObject({ state: "ready", width: 1920, height: 1080, filename: "patience_talk-2026.mp4" })

    // The transcriber was given the sound the browser sent, whole.
    expect(fake.heard).toHaveLength(1)
    expect(fake.heard[0].equals(webm())).toBe(true)
    // The selector was shown the talk as sentences, and asked for the length the creator wants.
    expect(fake.asked[0].sentences).toHaveLength(60)
    expect(fake.asked[0].longestSeconds).toBe(90)

    // Two picks stand; the one naming sentences that are not there is dropped. Each begins just before its first word.
    expect(source.clips.map((clip) => [clip.title, clip.origin, clip.status])).toEqual([
      ["On patience", "proposed", "proposed"],
      ["On anger", "proposed", "proposed"],
    ])
    const all = sentences(talk(60))
    expect(source.clips[0].startMs).toBeLessThanOrEqual(all[2].start)
    expect(source.clips[0].startMs).toBeGreaterThan(all[1].start)
    expect(source.clips[0].endMs).toBeGreaterThanOrEqual(all[9].end)

    expect(await wordsOfSource(db(), userId, sourceId)).toHaveLength(240)
    // The sound has done its work: only the video is kept.
    expect(s3.objects.size).toBe(1)
    expect((await row(sourceId)).model).toBe("test:model")
    expect(await listSources(db(), userId)).toMatchObject([{ id: sourceId, status: "ready", clipCount: 2 }])
  })

  it("is listened to as soon as the sound is in, while the video is still on its way", async () => {
    const sourceId = await bring(new Date(), { sendVideo: false })
    await runSource(db(), sourceId, services())
    const source = (await getSource(db(), userId, sourceId))!
    expect(source.status).toBe("ready")
    expect(source.video).toMatchObject({ state: "uploading" })

    // The upload never finished: the video can be sent again in its place.
    const again = await reopenVideo(db(), userId, sourceId, video)
    if (again.upload.upload.type !== "single") throw new Error("expected one request")
    await fetch(again.upload.upload.url, { method: "PUT", body: mp4() as BodyInit })
    await completeUpload(db(), userId, again.upload.assetId)
    expect((await getSource(db(), userId, sourceId))!.video.state).toBe("ready")
    expect(await db().select().from(mediaAssets)).toHaveLength(1)
  })

  it("refuses what the Clipper does not take, and more videos in a day than it listens to", async () => {
    await expect(openSource(db(), userId, { ...video, mime: "video/webm" })).rejects.toThrow(/MP4 and MOV/)
    await expect(openSource(db(), userId, { ...video, durationMs: 80 * 60_000 })).rejects.toThrow(/75 minutes/)
    await expect(openSource(db(), userId, { ...video, bytes: 5_000_000_000 })).rejects.toThrow(/4 GB/)

    const first = await bring()
    for (let i = 1; i < MAX_SOURCES_PER_DAY; i++) await bring()
    await expect(openSource(db(), userId, video)).rejects.toThrow(/Try again tomorrow/)
    // A deleted video still counts towards the day.
    await deleteSource(db(), userId, first)
    await expect(openSource(db(), userId, video)).rejects.toThrow(/Try again tomorrow/)
    // And the next day there is room again.
    await expect(openSource(db(), userId, video, new Date(Date.now() + 25 * 60 * 60_000))).resolves.toBeTruthy()
  })

  it("takes credits for the talk's length and its first proposal as it is handed over, and for a proposal alone after", async () => {
    // Six minutes of talk: a credit for every three minutes, and the proposal.
    const sourceId = await bring()
    expect(await creditsLeft(userId)).toBe(STARTING_CREDITS - 2 - PRICES.clips)
    // Handing it over again while it is being written down takes nothing more.
    await startListening(db(), userId, sourceId)
    expect(await creditsLeft(userId)).toBe(STARTING_CREDITS - 2 - PRICES.clips)
    await runSource(db(), sourceId, services())
    await proposeAgain(db(), userId, sourceId)
    expect(await creditsLeft(userId)).toBe(STARTING_CREDITS - 2 - PRICES.clips * 2)
  })

  it("turns a creator without the credits away before the video is sent, and takes nothing", async () => {
    await setCredits(userId, 2 + PRICES.clips - 1)
    await expect(openSource(db(), userId, video)).rejects.toThrow(OutOfCredits)
    expect(await db().select().from(clipperSources)).toEqual([])
    expect(await creditsLeft(userId)).toBe(2 + PRICES.clips - 1)
  })

  it("keeps one creator out of another's videos", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    const other = (await findOrCreateUser(db(), { uid: "google-oauth2|2", email: "pema@example.com", name: "Pema", picture: null })).id
    expect(await getSource(db(), other, sourceId)).toBeNull()
    expect(await wordsOfSource(db(), other, sourceId)).toBeNull()
    await expect(proposeAgain(db(), other, sourceId)).rejects.toThrow(/not here/)
    await expect(addClip(db(), other, sourceId, { first: 1, last: 3 })).rejects.toThrow(/not here/)
    const clipId = (await getSource(db(), userId, sourceId))!.clips[0].id
    await expect(moveClipEdge(db(), other, clipId, "end", "later")).rejects.toThrow(/not here/)
    await removeClip(db(), other, clipId)
    expect((await getSource(db(), userId, sourceId))!.clips).toHaveLength(2)
  })
})

describe("a step that fails", () => {
  it("is tried again later when the service was busy, and given up after three tries with the sound kept", async () => {
    let calls = 0
    const busy = services({
      transcribe: async () => {
        calls++
        throw new TranscriberBusy("busy")
      },
    })
    const sourceId = await bring()
    await runSource(db(), sourceId, busy)
    let now = await row(sourceId)
    expect(now).toMatchObject({ status: "listening", attempts: 1, lockedUntil: null })
    expect(now.runAt!.getTime()).toBeGreaterThan(Date.now())

    // Not yet due: nothing takes it.
    await runSource(db(), sourceId, busy)
    expect(await runDueSources(db(), busy)).toBe(0)
    expect(calls).toBe(1)

    for (let attempt = 2; attempt <= 3; attempt++) {
      await db()
        .update(clipperSources)
        .set({ runAt: new Date(Date.now() - 1000) })
        .where(eq(clipperSources.id, sourceId))
      expect(await runDueSources(db(), busy)).toBe(1)
    }
    expect(calls).toBe(3)
    now = await row(sourceId)
    expect(now).toMatchObject({ status: "failed", attempts: 0, lockedUntil: null })
    const view = (await getSource(db(), userId, sourceId))!
    expect(view.message).toMatch(/could not be written down/)
    expect(view.retryable).toBe(true)

    // Tried again as it is, and this time it is heard.
    await startListening(db(), userId, sourceId)
    await runSource(db(), sourceId, services())
    expect((await getSource(db(), userId, sourceId))!.status).toBe("ready")
  })

  it("fails for good, without its sound, when nothing was heard or the talk runs too long", async () => {
    const silent = await bring()
    await runSource(db(), silent, services({ transcribe: async () => Promise.reject(new RunError("No speech was heard in this video.")) }))
    expect(await getSource(db(), userId, silent)).toMatchObject({
      status: "failed",
      message: "No speech was heard in this video.",
      retryable: false,
    })
    // A talk that could not be written down gives back everything it took.
    expect(await creditsLeft(userId)).toBe(STARTING_CREDITS)

    const long = await bring()
    const words: Word[] = [{ text: "Late.", start: 77 * 60_000, end: 77 * 60_000 + 400 }]
    await runSource(db(), long, services({}, words))
    expect(await getSource(db(), userId, long)).toMatchObject({ status: "failed", retryable: false, heard: false })
    expect((await getSource(db(), userId, long))!.message).toMatch(/75 minutes/)
    // Only the two videos are left in the bucket.
    expect(s3.objects.size).toBe(2)
  })

  it("leaves a video that was written down ready when clips could not be proposed", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services({ proposeClips: async () => Promise.reject(new Error("the model broke")) }))
    const source = (await getSource(db(), userId, sourceId))!
    expect(source).toMatchObject({ status: "ready", heard: true, clips: [] })
    expect(source.message).toMatch(/could not be proposed/)
    // The talk was written down, so that is paid for; the proposal that failed is not.
    expect(await creditsLeft(userId)).toBe(STARTING_CREDITS - 2)

    // Its transcript is there to mark clips in, and proposing can be asked for again.
    await addClip(db(), userId, sourceId, { first: 1, last: 4 })
    await proposeAgain(db(), userId, sourceId)
    await runSource(db(), sourceId, services())
    expect(await getSource(db(), userId, sourceId)).toMatchObject({ status: "ready", message: null })
  })

  it("is taken up by the next worker when the one that held it is gone, and by no second worker while it is held", async () => {
    const sourceId = await bring()
    let second = 0
    const slow = services({
      transcribe: async () => {
        // While this worker listens, another comes by and finds the step held.
        await runSource(db(), sourceId, services({ transcribe: async () => Promise.reject(new Error(`second worker ${++second}`)) }))
        return { words: talk(60), language: "en", usage: {} }
      },
    })
    await runSource(db(), sourceId, slow)
    expect(second).toBe(0)
    expect((await row(sourceId)).status).toBe("ready")

    // A worker that died mid-step leaves its lease to run out.
    const lost = await bring()
    await db()
      .update(clipperSources)
      .set({ lockedUntil: new Date(Date.now() - 1000), attempts: 1 })
      .where(eq(clipperSources.id, lost))
    expect(await runDueSources(db(), services())).toBe(1)
    expect((await row(lost)).status).toBe("ready")
  })
})

describe("the clips of a video", () => {
  it("can be moved a sentence at a time, renamed, marked by hand and removed", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    const all = sentences(talk(60))
    const [first] = (await getSource(db(), userId, sourceId))!.clips

    const longer = await moveClipEdge(db(), userId, first.id, "end", "later")
    expect(longer.endMs).toBeGreaterThanOrEqual(all[10].end)
    expect(longer.edited).toBe(true)
    const later = await moveClipEdge(db(), userId, first.id, "start", "later")
    expect(later.startMs).toBeGreaterThan(first.startMs)
    expect((await renameClip(db(), userId, first.id, "  Patience   is not waiting ")).title).toBe("Patience is not waiting")
    await expect(renameClip(db(), userId, first.id, "  ")).rejects.toThrow(/needs a title/)

    const mine = await addClip(db(), userId, sourceId, { first: 50, last: 54 })
    expect(mine).toMatchObject({ origin: "own", title: "Sentence number 50 ends. Sentence number 51 ends. Sentence…" })
    await expect(addClip(db(), userId, sourceId, { first: 59, last: 70 })).rejects.toThrow(/not in the talk/)
    await expect(addClip(db(), userId, sourceId, { first: 1, last: 40 })).rejects.toThrow(/at most 3 minutes/)

    // One sentence of six seconds is a clip; it cannot lose its only sentence.
    const short = await addClip(db(), userId, sourceId, { first: 20, last: 20 })
    await expect(moveClipEdge(db(), userId, short.id, "end", "earlier")).rejects.toThrow(/at least one sentence/)
    await removeClip(db(), userId, short.id)
    expect((await getSource(db(), userId, sourceId))!.clips.map((clip) => clip.id)).not.toContain(short.id)
  })

  it("keeps what the creator touched when clips are proposed again", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    const [patience, anger] = (await getSource(db(), userId, sourceId))!.clips
    await renameClip(db(), userId, patience.id, "Kept by the creator")
    const mine = await addClip(db(), userId, sourceId, { first: 50, last: 54 })

    await proposeAgain(db(), userId, sourceId, { note: "The part about generosity", longestSeconds: 180 })
    expect((await getSource(db(), userId, sourceId))!.status).toBe("choosing")
    const again = services({
      proposeClips: async (input) => {
        again.asked.push(input)
        return {
          picks: [
            // Mostly the same stretch as the clip that was kept: left out.
            { first: 3, last: 9, title: "Patience again", reason: "" },
            { first: 40, last: 47, title: "On generosity", reason: "One teaching." },
          ],
          usage: {},
        }
      },
    })
    await runSource(db(), sourceId, again)

    expect(again.heard).toHaveLength(0)
    expect(again.asked[0]).toMatchObject({ note: "The part about generosity", longestSeconds: 180 })
    const clips = (await getSource(db(), userId, sourceId))!.clips
    expect(clips.map((clip) => clip.title)).toEqual(["Kept by the creator", "On generosity", mine.title])
    expect(clips.map((clip) => clip.id)).not.toContain(anger.id)
  })

  it("are proposed only so many times in a day", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    const stamps = Array.from({ length: MAX_PROPOSALS_PER_DAY }, () => new Date())
    await db().update(clipperSources).set({ proposedAt: stamps }).where(eq(clipperSources.id, sourceId))
    expect((await getSource(db(), userId, sourceId))!.proposalsLeft).toBe(0)
    await expect(proposeAgain(db(), userId, sourceId)).rejects.toThrow(/Try again tomorrow/)
    await expect(proposeAgain(db(), userId, sourceId, {}, new Date(Date.now() + 25 * 60 * 60_000))).resolves.toBeUndefined()
  })
})

describe("a clip made into a video", () => {
  /** Makes a clip as the browser does: says how large the file is, sends it where it is told, and has it tied to the clip. */
  async function makeIt(clip: ClipView) {
    const plan = await openClipFile(db(), userId, clip.id, { bytes: 4096, width: 720, height: 1280, durationMs: clip.endMs - clip.startMs })
    if (plan.upload.type !== "single") throw new Error("expected one request")
    await fetch(plan.upload.url, { method: "PUT", body: mp4() as BodyInit })
    await completeUpload(db(), userId, plan.assetId)
    return keepClipFile(db(), userId, clip.id, plan.assetId, madeOf(clip))
  }
  const assets = async () => (await db().select().from(mediaAssets).where(eq(mediaAssets.userId, userId))).map((asset) => asset.id)

  it("arrives as an upload, is tied to its clip, and says when the clip has changed since", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    const [clip] = (await getSource(db(), userId, sourceId))!.clips
    expect(clip).toMatchObject({ status: "proposed", shape: "upright-crop", focus: 50, spread: 0, file: null })
    await expect(madeClip(db(), userId, clip.id)).rejects.toThrow(/Make the clip first/)

    const made = await makeIt(clip)
    expect(made).toMatchObject({ status: "made", file: { bytes: 4096, current: true } })
    expect(made.file?.url).toContain("X-Amz-Signature")
    expect(decodeURIComponent(made.file?.downloadUrl ?? "")).toContain('attachment; filename="On patience.mp4"')
    expect(await madeClip(db(), userId, clip.id)).toEqual({ title: "On patience", assetId: made.file?.assetId })
    // It is a post's kind of file, counted with the creator's posts and not with their videos.
    const [file] = await db().select().from(mediaAssets).where(eq(mediaAssets.id, made.file!.assetId))
    expect(file).toMatchObject({ kind: "video", allowance: "posts", originalFilename: "On patience.mp4" })

    const moved = await moveClipEdge(db(), userId, clip.id, "end", "later")
    expect(moved.file).toMatchObject({ assetId: made.file?.assetId, current: false })
    const shaped = await shapeClip(db(), userId, clip.id, { shape: "wide", focus: 80, spread: 40 })
    expect(shaped).toMatchObject({ shape: "wide", focus: 50, spread: 0, file: { current: false } })
    await expect(shapeClip(db(), userId, clip.id, { shape: "round", focus: 50, spread: 0 })).rejects.toThrow(/not a shape/)

    // Made again: the new video takes the place of the old, which is removed.
    const again = await makeIt(shaped)
    expect(again.file).toMatchObject({ current: true })
    expect(again.file?.assetId).not.toBe(made.file?.assetId)
    expect(await assets()).not.toContain(made.file?.assetId)

    // Its window widened: kept within range, and the video is of the clip as it was until it is made again.
    const widened = await shapeClip(db(), userId, clip.id, { shape: "upright-crop", focus: 30, spread: 140 })
    expect(widened).toMatchObject({ shape: "upright-crop", focus: 30, spread: 100, file: { current: false } })
    const closer = await shapeClip(db(), userId, clip.id, { shape: "upright-crop", focus: 30, spread: 45 })
    expect((await makeIt(closer)).file).toMatchObject({ current: true })
    expect((await shapeClip(db(), userId, clip.id, { shape: "upright-crop", focus: 30, spread: 50 })).file).toMatchObject({
      current: false,
    })
  })

  it("has captions when its creator turns them on, with the lines they put right", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    const [clip, other] = (await getSource(db(), userId, sourceId))!.clips
    expect(clip).toMatchObject({ captions: false, captionEdits: {} })
    const words = (await wordsOfSource(db(), userId, sourceId))!
    const lines = clipCues(cuesOf(words, sentences(words)), clip)
    expect(lines.length).toBeGreaterThan(1)

    // Made without captions, then given them: the video is of the clip as it was.
    const plain = await makeIt(clip)
    const on = await captionClip(db(), userId, clip.id, { on: true, edits: {} })
    expect(on).toMatchObject({ captions: true, captionEdits: {}, edited: true, file: { assetId: plain.file?.assetId, current: false } })
    const captioned = await makeIt(on)
    expect(captioned.file).toMatchObject({ current: true })

    // A line put right is kept; one typed back to what was heard, and one the talk does not have, are not.
    const [first, second] = lines
    const corrected = await captionClip(db(), userId, clip.id, {
      on: true,
      edits: { [first.key]: "  Patience,  said plainly. ", [second.key]: second.text, 999999: "Not in the talk" },
    })
    expect(corrected.captionEdits).toEqual({ [first.key]: "Patience, said plainly." })
    expect(corrected.file).toMatchObject({ current: false })
    expect((await makeIt(corrected)).file).toMatchObject({ current: true })

    // Turned off, the corrections wait for the captions to come back; the video made with them is of the earlier clip.
    const off = await captionClip(db(), userId, clip.id, { on: false, edits: corrected.captionEdits })
    expect(off).toMatchObject({ captions: false, captionEdits: { [first.key]: "Patience, said plainly." }, file: { current: false } })

    // Another creator cannot caption it, and it survives a new proposal like any clip its creator changed.
    const stranger = (await findOrCreateUser(db(), { uid: "google-oauth2|4", email: "lhamo@example.com", name: "Lhamo", picture: null })).id
    await expect(captionClip(db(), stranger, clip.id, { on: true, edits: {} })).rejects.toThrow(/not here any more/)
    await proposeAgain(db(), userId, sourceId)
    await runSource(db(), sourceId, services({ proposeClips: async () => ({ picks: [], usage: {} }) }))
    const left = (await getSource(db(), userId, sourceId))!.clips.map((kept) => kept.id)
    expect(left).toContain(clip.id)
    expect(left).not.toContain(other.id)
  })

  it("stays through a new proposal, and goes with its clip", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    const [clip] = (await getSource(db(), userId, sourceId))!.clips
    const made = await makeIt(clip)

    await proposeAgain(db(), userId, sourceId)
    await runSource(db(), sourceId, services({ proposeClips: async () => ({ picks: [], usage: {} }) }))
    expect((await getSource(db(), userId, sourceId))!.clips.map((kept) => kept.id)).toEqual([clip.id])

    await removeClip(db(), userId, clip.id)
    expect(await assets()).not.toContain(made.file?.assetId)
  })

  it("takes only the creator's own whole video, and only for one clip", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    const [first, second] = (await getSource(db(), userId, sourceId))!.clips
    const from = { startMs: first.startMs, endMs: first.endMs, shape: first.shape, focus: first.focus }

    // Announced and never sent.
    const plan = await openClipFile(db(), userId, first.id, { bytes: 4096 })
    await expect(keepClipFile(db(), userId, first.id, plan.assetId, from)).rejects.toThrow(/did not arrive whole/)
    // The source's own sound is the creator's file, and no clip.
    const [{ soundAssetId }] = await db().select().from(clipperSources).where(eq(clipperSources.id, sourceId))
    if (soundAssetId) await expect(keepClipFile(db(), userId, first.id, soundAssetId, from)).rejects.toThrow(/did not arrive whole/)

    const made = await makeIt(first)
    await expect(keepClipFile(db(), userId, second.id, made.file!.assetId, from)).rejects.toThrow(/already another clip/)

    const stranger = (await findOrCreateUser(db(), { uid: "google-oauth2|3", email: "dolma@example.com", name: "Dolma", picture: null })).id
    await expect(openClipFile(db(), stranger, first.id, { bytes: 4096 })).rejects.toThrow(/not here any more/)
    await expect(madeClip(db(), stranger, first.id)).rejects.toThrow(/not here any more/)
  })

  it("can be put on a post, and then outlives its clip", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    const [clip] = (await getSource(db(), userId, sourceId))!.clips
    const made = await makeIt(clip)

    // What "Post this clip" does (app/studio/clipper/actions.ts).
    const { title, assetId } = await madeClip(db(), userId, clip.id)
    const postId = await createDraft(db(), userId)
    await saveDraft(db(), userId, postId, {
      body: title,
      accountIds: [],
      media: [{ id: assetId, altText: null }],
      overrides: {},
      options: {},
    })
    const post = await getPost(db(), userId, postId)
    expect(post).toMatchObject({ body: "On patience", status: "draft", media: [{ id: made.file?.assetId, kind: "video" }] })

    // The post is using the file: removing the clip, or the whole video, leaves it.
    await removeClip(db(), userId, clip.id)
    await deleteSource(db(), userId, sourceId)
    expect(await assets()).toEqual([made.file?.assetId])
  })
})

describe("letting go of a video", () => {
  it("removes its files, its transcript and its clips at once", async () => {
    const sourceId = await bring()
    await runSource(db(), sourceId, services())
    await deleteSource(db(), userId, sourceId)

    expect(await getSource(db(), userId, sourceId)).toBeNull()
    expect(await listSources(db(), userId)).toEqual([])
    expect(await wordsOfSource(db(), userId, sourceId)).toBeNull()
    expect(s3.objects.size).toBe(0)
    expect(await db().select().from(mediaAssets)).toHaveLength(0)
    // A worker that was still on it finds nothing to keep.
    await runSource(db(), sourceId, services())
    expect((await row(sourceId)).deletedAt).not.toBeNull()
  })

  it("clears out a video whose sound never came after a day, and the rows of deleted videos a day on", async () => {
    const { sourceId } = await openSource(db(), userId, video)
    const kept = await bring()
    expect(await cleanUpSources(db())).toBe(0)

    const tomorrow = new Date(Date.now() + 25 * 60 * 60_000)
    expect(await cleanUpSources(db(), tomorrow)).toBe(1)
    expect((await row(sourceId)).deletedAt).not.toBeNull()
    expect((await row(kept)).deletedAt).toBeNull()

    expect(await cleanUpSources(db(), new Date(tomorrow.getTime() + 25 * 60 * 60_000))).toBe(1)
    expect(await row(sourceId)).toBeUndefined()
  })
})
