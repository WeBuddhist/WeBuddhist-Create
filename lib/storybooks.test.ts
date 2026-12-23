import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { proposeCast } from "@/lib/cast"
import { OutOfCredits } from "@/lib/credits"
import { PRICES, STARTING_CREDITS } from "@/lib/credits/rules"
import { db } from "@/lib/db"
import { mediaAssets, users } from "@/lib/db/schema"
import { finishFrame, removeFrame, startFrames } from "@/lib/frames"
import { cleanUpMedia, deleteAsset } from "@/lib/media"
import { MAX_IMAGES_PER_DAY, type Brief } from "@/lib/script/rules"
import { approveLook, deleteScript, finishBrief, finishScript, getScript, startFromBrief, startScript } from "@/lib/scripts"
import { resetStorage } from "@/lib/storage"
import { readingFor, type Book } from "@/lib/storybook/rules"
import {
  createStorybook,
  deleteStorybook,
  failCover,
  finishCover,
  getStorybook,
  listStorybooks,
  saveStorybook,
  startCover,
  StorybookError,
  storybooksOf,
} from "@/lib/storybooks"
import { findOrCreateUser } from "@/lib/users"
import { finishClip, startClips } from "@/lib/voice"
import { creditsLeft, setCredits } from "@/tests/credits"
import { startFakeS3 } from "@/tests/fake-s3"
import { wav } from "@/tests/wav"

/* Storybooks against the database and a stand-in for S3: made from a
   finished storyboard, changed, given a new cover, and outliving the story
   they came from. */

let s3: Awaited<ReturnType<typeof startFakeS3>>
let tenzin: string
let pema: string
const now = new Date("2026-12-17T10:00:00Z")
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)

const brief: Brief = {
  meaning: "A kept promise is worth more than a quick meal.",
  character: "A young fox who wants to be trusted.",
  setting: "A farm, late summer.",
  beats: { hook: "a", conflict: "b", journey: "c", turningPoint: "d", transformation: "e", lesson: "f" },
  teaching: "Generosity.",
}
const body = "# The fox\n\n[Visual: the fox at dusk]\nThe fox came.\n\n[Visual: a bowl]\nIt waited."

const picture = () => {
  const bytes = new Uint8Array(64)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  new DataView(bytes.buffer).setUint32(16, 1920)
  new DataView(bytes.buffer).setUint32(20, 1080)
  return { bytes, mime: "image/png", filename: "scene.png" }
}

/** A finished story with its look approved, and `drawn` of its scenes drawn. */
async function story(userId: string, drawn = [1, 2]) {
  const id = await startScript(db(), userId, { prompt: "a fox", durationSeconds: 60 }, now)
  await finishBrief(db(), id, { brief, passages: [], model: "test:model", usage: {} }, now)
  await startFromBrief(db(), userId, id, brief, now)
  await finishScript(db(), id, { title: "The fox", body, language: "en", sources: [], tags: [], model: "test:model", usage: {} }, now)
  await proposeCast(
    db(),
    userId,
    id,
    {
      style: "Gouache.",
      palette: "Ochre.",
      cast: [
        { name: "The bowl", role: "prop", description: "A clay bowl.", features: "" },
        { name: "The fox", role: "character", description: "A young fox.", features: "A notched ear." },
      ],
    },
    now,
  )
  await approveLook(db(), userId, id, now)
  await draw(userId, id, drawn)
  return id
}
async function draw(userId: string, scriptId: string, scenes: number[], at = now) {
  if (scenes.length === 0) return
  for (const job of await startFrames(db(), userId, scriptId, scenes, at))
    await finishFrame(db(), userId, job.frameId, picture(), "a prompt", at)
}
const read = async (id: string, at = now) => (await getStorybook(db(), tenzin, id, at))!
const titled = (book: Book, title: string): Book => ({ ...book, cover: { ...book.cover, title } })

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

describe("making a storybook", () => {
  it("takes the words and the newest picture of every scene", async () => {
    const scriptId = await story(tenzin)
    await draw(tenzin, scriptId, [2], later(5))
    const id = await createStorybook(db(), tenzin, scriptId, later(6))
    const made = await read(id, later(6))
    const frames = (await getScript(db(), tenzin, scriptId, later(6)))!.frames
    const newest = (scene: number) => frames.find((frame) => frame.sceneIndex === scene)!.picture!.id
    expect(made.book.openings.map(({ text, pictureId }) => [text, pictureId])).toEqual([
      ["The fox came.", newest(1)],
      ["It waited.", newest(2)],
      ["", null],
    ])
    expect(made.book.cover).toMatchObject({ title: "The fox", author: "Tenzin" })
    expect(made.pictures.map((view) => view.id)).toEqual([newest(1), newest(2)])
    expect(made.pictures[0].url).toContain("http")
    expect(made).toMatchObject({ revision: 1, scriptId, coverStatus: "none" })
  })

  it("is refused until every scene has its picture, and says which do not", async () => {
    await expect(createStorybook(db(), tenzin, await story(tenzin, []), now)).rejects.toThrow("Scenes 1 and 2 have no finished picture yet")
    const scriptId = await story(tenzin, [1])
    await expect(createStorybook(db(), tenzin, scriptId, now)).rejects.toThrow("Scene 2 has no finished picture yet")
    // One being drawn again is not finished.
    await draw(tenzin, scriptId, [2])
    await startFrames(db(), tenzin, scriptId, [1], later(1))
    await expect(createStorybook(db(), tenzin, scriptId, later(2))).rejects.toThrow("Scene 1 has")
  })

  it("is for the story's owner only", async () => {
    await expect(createStorybook(db(), pema, await story(tenzin), now)).rejects.toThrow(StorybookError)
  })

  it("is listed for its owner, and with its story", async () => {
    const scriptId = await story(tenzin)
    const first = await createStorybook(db(), tenzin, scriptId, now)
    const second = await createStorybook(db(), tenzin, scriptId, later(1))
    expect((await listStorybooks(db(), tenzin)).map((card) => [card.id, card.title, card.openings])).toEqual([
      [second, "The fox", 3],
      [first, "The fox", 3],
    ])
    expect((await listStorybooks(db(), tenzin))[0].cover?.url).toContain("http")
    expect((await storybooksOf(db(), tenzin, scriptId)).map((book) => book.id)).toEqual([second, first])
    expect(await listStorybooks(db(), pema)).toEqual([])
    expect(await storybooksOf(db(), pema, scriptId)).toEqual([])
    expect(await getStorybook(db(), pema, first, now)).toBeNull()
  })
})

describe("the voice of a storybook", () => {
  const record = async (scriptId: string, scenes: number[], at: Date) => {
    for (const job of await startClips(db(), tenzin, scriptId, scenes, at))
      await finishClip(db(), tenzin, job.clipId, { bytes: wav(1), mime: "audio/wav", filename: "scene.wav" }, at)
  }

  it("is the story's voice-over, recorded before the book or after it, the newest first", async () => {
    const scriptId = await story(tenzin)
    const id = await createStorybook(db(), tenzin, scriptId, now)
    expect((await read(id)).readings).toEqual([])
    await record(scriptId, [1, 2], later(1))
    const first = await read(id)
    const voiceOf = (view: typeof first, page: number) => readingFor(view.book.openings[page], view.readings)
    // The first scene's clip also reads the heading, which is not on its page.
    expect(voiceOf(first, 0)?.narration).toBe("The fox The fox came.")
    expect(voiceOf(first, 1)).toMatchObject({ narration: "It waited.", url: expect.stringContaining("http") })
    await record(scriptId, [2], later(2))
    const again = await read(id)
    const path = (url?: string) => url && new URL(url).pathname
    expect(again.readings).toHaveLength(3)
    expect(path(voiceOf(again, 1)?.url)).not.toBe(path(voiceOf(first, 1)?.url))
    // It goes with the story.
    await deleteScript(db(), tenzin, scriptId)
    expect((await read(id)).readings).toEqual([])
  })
})

describe("saving a storybook", () => {
  it("keeps the book, and refuses a save that began from an older one", async () => {
    const id = await createStorybook(db(), tenzin, await story(tenzin), now)
    const { book } = await read(id)
    expect(await saveStorybook(db(), tenzin, id, 1, titled(book, "One"), later(1))).toBe(2)
    await expect(saveStorybook(db(), tenzin, id, 1, titled(book, "Two"), later(2))).rejects.toThrow(/another tab/)
    expect(await read(id)).toMatchObject({ revision: 2, book: { cover: { title: "One" } } })
  })

  it("refuses a picture that is not the book's, and someone else's book", async () => {
    const id = await createStorybook(db(), tenzin, await story(tenzin), now)
    const theirs = await createStorybook(db(), pema, await story(pema), now)
    const { book } = await read(id)
    const other = (await getStorybook(db(), pema, theirs, now))!.pictures[0].id
    const borrowed = { ...book, cover: { ...book.cover, pictureId: other } }
    await expect(saveStorybook(db(), tenzin, id, 1, borrowed, now)).rejects.toThrow(/not in this storybook/)
    await expect(saveStorybook(db(), tenzin, theirs, 1, book, now)).rejects.toThrow(/not here any more/)
  })
})

describe("the pictures of a storybook", () => {
  it("stay when the frame or the whole story they came from is deleted, and go with the book", async () => {
    const scriptId = await story(tenzin)
    const id = await createStorybook(db(), tenzin, scriptId, now)
    const frames = (await getScript(db(), tenzin, scriptId, now))!.frames
    await removeFrame(db(), tenzin, scriptId, frames[0].id)
    await deleteScript(db(), tenzin, scriptId)
    await cleanUpMedia(db(), later(60 * 48))

    const left = await read(id)
    expect(left.scriptId).toBeNull()
    expect(left.pictures).toHaveLength(2)
    expect(s3.objects.size).toBe(2)
    await expect(deleteAsset(db(), tenzin, left.pictures[0].id)).rejects.toThrow(/is using that file/)

    await deleteStorybook(db(), pema, id)
    expect(s3.objects.size).toBe(2)
    await deleteStorybook(db(), tenzin, id)
    expect(await getStorybook(db(), tenzin, id, now)).toBeNull()
    expect(s3.objects.size).toBe(0)
    expect(await db().select().from(mediaAssets)).toEqual([])
  })

  it("stay with the story when the book is deleted first", async () => {
    const scriptId = await story(tenzin)
    await deleteStorybook(db(), tenzin, await createStorybook(db(), tenzin, scriptId, now))
    expect((await getScript(db(), tenzin, scriptId, now))!.frames.every((frame) => frame.picture)).toBe(true)
    expect(s3.objects.size).toBe(2)
  })
})

describe("a new cover", () => {
  it("is drawn in the story's look, with its characters first, and joins the book's pictures", async () => {
    const id = await createStorybook(db(), tenzin, await story(tenzin), now)
    const job = await startCover(db(), tenzin, id, "  The fox under an old tree  ", now)
    expect(job.look).toEqual({ style: "Gouache.", palette: "Ochre.", format: "1:1" })
    expect(job.scene.visual).toContain("The fox under an old tree")
    expect(job.cast.map((member) => member.name)).toEqual(["The fox", "The bowl"])
    expect(await read(id)).toMatchObject({ coverStatus: "drawing" })
    await expect(startCover(db(), tenzin, id, "", later(1))).rejects.toThrow(/being drawn/)

    // The book can be changed while it is drawn.
    const { book } = await read(id)
    await saveStorybook(db(), tenzin, id, 1, titled(book, "New"), later(1))
    expect(await finishCover(db(), tenzin, id, picture())).toBe(true)
    const drawn = await read(id)
    expect(drawn).toMatchObject({ coverStatus: "drawn", revision: 2, book: { cover: { title: "New" } } })
    expect(drawn.pictures).toHaveLength(3)
    // It is the book's, so it can go on the cover.
    const added = drawn.pictures[2].id
    await saveStorybook(db(), tenzin, id, 2, { ...drawn.book, cover: { ...drawn.book.cover, pictureId: added } }, later(2))
  })

  it("shows the main character when nothing is asked for", async () => {
    const id = await createStorybook(db(), tenzin, await story(tenzin), now)
    expect((await startCover(db(), tenzin, id, "", now)).scene.visual).toContain("A young fox who wants to be trusted.")
  })

  it("says why there is none, and can be asked for again", async () => {
    const id = await createStorybook(db(), tenzin, await story(tenzin), now)
    const before = await creditsLeft(tenzin)
    await startCover(db(), tenzin, id, "", now)
    expect(await creditsLeft(tenzin)).toBe(before - PRICES.cover)
    await failCover(db(), tenzin, id, "The model is busy.")
    expect(await read(id)).toMatchObject({ coverStatus: "failed", coverError: "The model is busy." })
    // The cover that was not drawn gave its credits back.
    expect(await creditsLeft(tenzin)).toBe(before)
    await startCover(db(), tenzin, id, "", later(1))
    // Lost by the server: it reads as failed, and can be asked for again.
    expect(await read(id, later(10))).toMatchObject({ coverStatus: "failed", coverError: expect.stringContaining("interrupted") })
    await startCover(db(), tenzin, id, "", later(10))
  })

  it("leaves nothing in the bucket when the book is gone before it is drawn", async () => {
    const scriptId = await story(tenzin)
    const id = await createStorybook(db(), tenzin, scriptId, now)
    await startCover(db(), tenzin, id, "", now)
    await deleteStorybook(db(), tenzin, id)
    expect(await finishCover(db(), tenzin, id, picture())).toBe(false)
    expect(s3.objects.size).toBe(2)
  })

  it("is refused without the story, for someone else, without the credits, and past the day's pictures", async () => {
    const scriptId = await story(tenzin)
    const id = await createStorybook(db(), tenzin, scriptId, now)
    await expect(startCover(db(), pema, id, "", now)).rejects.toThrow(/not here any more/)
    await setCredits(tenzin, PRICES.cover - 1)
    await expect(startCover(db(), tenzin, id, "", now)).rejects.toThrow(OutOfCredits)
    expect(await read(id)).toMatchObject({ coverStatus: "none" })
    await setCredits(tenzin, STARTING_CREDITS)
    const at = new Date()
    const [one] = await db().select().from(mediaAssets)
    const rows = Array.from({ length: MAX_IMAGES_PER_DAY }, (_, index) => ({
      ...one,
      id: undefined,
      storageKey: `k-${index}`,
      createdAt: at,
    }))
    await db().insert(mediaAssets).values(rows)
    await expect(startCover(db(), tenzin, id, "", at)).rejects.toThrow(/in the last day/)
    await deleteScript(db(), tenzin, scriptId)
    await expect(startCover(db(), tenzin, id, "", at)).rejects.toThrow(/is gone/)
  })
})
