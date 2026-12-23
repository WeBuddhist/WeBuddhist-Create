import { eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { addCharacter, CastError, failSheet, finishSheet, proposeCast, removeCharacter, saveCharacter, startSheet } from "@/lib/cast"
import { OutOfCredits } from "@/lib/credits"
import { PRICES } from "@/lib/credits/rules"
import { db } from "@/lib/db"
import { mediaAssets, users } from "@/lib/db/schema"
import { cleanUpMedia } from "@/lib/media"
import { MAX_IMAGES_PER_DAY, type Brief } from "@/lib/script/rules"
import {
  approveLook,
  deleteScript,
  finishBrief,
  finishScript,
  getScript,
  reopenLook,
  saveLook,
  ScriptError,
  shareScript,
  startFromBrief,
  startScript,
} from "@/lib/scripts"
import { resetStorage } from "@/lib/storage"
import { findOrCreateUser } from "@/lib/users"
import { creditsLeft, setCredits } from "@/tests/credits"
import { startFakeS3 } from "@/tests/fake-s3"

/* The look and the cast of a story: proposed, edited, approved, drawn,
   against a stand-in for S3. The agents are stood in for by their
   results: a proposal here, a picture there. */

let s3: Awaited<ReturnType<typeof startFakeS3>>
let tenzin: string
let pema: string
const now = new Date("2026-12-14T10:00:00Z")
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
    {
      name: "The fox",
      role: "character" as const,
      description: "A young fox, rust-red, with a white chest.",
      features: "A notch in the left ear.",
    },
    { name: "The henhouse", role: "place" as const, description: "A low wooden hut.", features: "Three steps to its door." },
  ],
}
const png = (size = 64) => {
  const bytes = new Uint8Array(size)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  new DataView(bytes.buffer).setUint32(16, 1920)
  new DataView(bytes.buffer).setUint32(20, 1080)
  return bytes
}
const picture = (size = 64) => ({ bytes: png(size), mime: "image/png", filename: "the-fox.png" })

/** A finished story of `userId`'s, planned and written. */
async function story(userId: string) {
  const id = await startScript(db(), userId, { prompt: "a story about a fox", durationSeconds: 120 }, now)
  await finishBrief(db(), id, { brief, passages: [], model: "test:model", usage: {} }, now)
  await startFromBrief(db(), userId, id, brief, now)
  await finishScript(
    db(),
    id,
    {
      title: "The fox who waited",
      body: "# The fox who waited\n\nThe fox waited.",
      language: "en",
      sources: [],
      tags: [],
      model: "test:model",
      usage: {},
    },
    now,
  )
  return id
}
/** A story with its look proposed and approved. */
async function approved(userId: string) {
  const id = await story(userId)
  await proposeCast(db(), userId, id, proposal, now)
  await approveLook(db(), userId, id, now)
  return id
}
const castOf = async (userId: string, id: string, at = now) => (await getScript(db(), userId, id, at))!.look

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

describe("the look", () => {
  it("begins empty, takes the proposal with its cast, and is edited until approved", async () => {
    const id = await story(tenzin)
    expect(await castOf(tenzin, id)).toMatchObject({
      style: null,
      palette: null,
      format: "16:9",
      approvedAt: null,
      drawn: false,
      characters: [],
    })

    await proposeCast(db(), tenzin, id, proposal, now)
    const look = await castOf(tenzin, id)
    expect(look).toMatchObject({ style: proposal.style, palette: proposal.palette, approvedAt: null })
    expect(look.characters.map((member) => [member.name, member.role, member.sheetStatus])).toEqual([
      ["The fox", "character", "none"],
      ["The henhouse", "place", "none"],
    ])

    await saveLook(db(), tenzin, id, { style: "Cut paper, flat colour.", palette: "Ochre and indigo.", format: "9:16" }, later(1))
    expect(await castOf(tenzin, id)).toMatchObject({ style: "Cut paper, flat colour.", format: "9:16" })

    await approveLook(db(), tenzin, id, later(2))
    expect((await castOf(tenzin, id)).approvedAt).toBe(later(2).toISOString())
    await expect(saveLook(db(), tenzin, id, { style: "Other", palette: "" })).rejects.toThrow(ScriptError)
    await expect(proposeCast(db(), tenzin, id, proposal)).rejects.toThrow(CastError)
    await expect(approveLook(db(), tenzin, id)).rejects.toThrow(/approved already/)
  })

  it("proposes again over what was there, before approval", async () => {
    const id = await story(tenzin)
    await proposeCast(db(), tenzin, id, proposal, now)
    await proposeCast(
      db(),
      tenzin,
      id,
      { ...proposal, cast: [{ name: "The hen", role: "character", description: "A brown hen.", features: "" }] },
      later(1),
    )
    expect((await castOf(tenzin, id)).characters.map((member) => member.name)).toEqual(["The hen"])
  })

  it("cannot be approved before it exists, or by anyone but the owner, or on an unfinished script", async () => {
    const id = await story(tenzin)
    await expect(approveLook(db(), tenzin, id)).rejects.toThrow(/there is none yet/)
    await expect(proposeCast(db(), pema, id, proposal)).rejects.toThrow(ScriptError)
    await expect(saveLook(db(), pema, id, { style: "Mine", palette: "" })).rejects.toThrow(ScriptError)
    const unfinished = await startScript(db(), tenzin, { prompt: "x", durationSeconds: 60 }, now)
    await expect(saveLook(db(), tenzin, unfinished, { style: "Early", palette: "" })).rejects.toThrow(/not finished/)
  })

  it("can be opened again until a sheet is drawn", async () => {
    const id = await approved(tenzin)
    await reopenLook(db(), tenzin, id, later(1))
    expect((await castOf(tenzin, id)).approvedAt).toBeNull()
    await approveLook(db(), tenzin, id, later(2))
    const [fox] = (await castOf(tenzin, id)).characters
    await startSheet(db(), tenzin, id, fox.id, later(3))
    await finishSheet(db(), tenzin, fox.id, picture(), later(4))
    await expect(reopenLook(db(), tenzin, id)).rejects.toThrow(/stays/)
  })
})

describe("the cast", () => {
  it("is added to, edited and taken from, one member at a time, up to the limit", async () => {
    const id = await story(tenzin)
    await proposeCast(db(), tenzin, id, proposal, now)
    const bowl = await addCharacter(db(), tenzin, id, {
      name: " The bowl ",
      role: "prop",
      description: "A clay bowl.",
      features: "A chip on the rim.",
    })
    expect((await castOf(tenzin, id)).characters.map((member) => member.name)).toEqual(["The fox", "The henhouse", "The bowl"])

    await saveCharacter(db(), tenzin, id, bowl, { name: "The begging bowl", role: "prop", description: "A dark clay bowl.", features: "" })
    expect((await castOf(tenzin, id)).characters.at(-1)).toMatchObject({ name: "The begging bowl", description: "A dark clay bowl." })

    await expect(addCharacter(db(), tenzin, id, { name: "", role: "prop", description: "x", features: "" })).rejects.toThrow(/a name/)
    await expect(addCharacter(db(), tenzin, id, { name: "Nameless", role: "prop", description: " ", features: "" })).rejects.toThrow(
      /Describe/,
    )
    await expect(saveCharacter(db(), pema, id, bowl, { name: "Mine", role: "prop", description: "x", features: "" })).rejects.toThrow(
      ScriptError,
    )

    await removeCharacter(db(), tenzin, id, bowl)
    expect((await castOf(tenzin, id)).characters).toHaveLength(2)

    for (let index = 0; index < 10; index++) {
      await addCharacter(db(), tenzin, id, { name: `Villager ${index}`, role: "character", description: "A villager.", features: "" })
    }
    await expect(addCharacter(db(), tenzin, id, { name: "One more", role: "character", description: "x", features: "" })).rejects.toThrow(
      /up to/,
    )
  })

  it("is read with a shared script, by anyone, and nothing else of it", async () => {
    const id = await approved(tenzin)
    expect(await getScript(db(), pema, id, now)).toBeNull()
    await shareScript(db(), tenzin, id, ["fox"], now)
    const theirs = await castOf(pema, id)
    expect(theirs.characters.map((member) => member.name)).toEqual(["The fox", "The henhouse"])
    expect(theirs.style).toBe(proposal.style)
  })
})

describe("a sheet", () => {
  it("is drawn in the approved look, stored, counted, and the earlier ones kept when drawn again", async () => {
    const id = await approved(tenzin)
    const [fox] = (await castOf(tenzin, id)).characters

    const job = await startSheet(db(), tenzin, id, fox.id, later(1))
    expect(job).toEqual({
      look: { style: proposal.style, palette: proposal.palette, format: "16:9" },
      subject: proposal.cast[0],
    })
    expect((await castOf(tenzin, id, later(1))).characters[0]).toMatchObject({ sheetStatus: "drawing", sheet: null })
    await expect(startSheet(db(), tenzin, id, fox.id, later(1))).rejects.toThrow(/being drawn/)

    expect(await finishSheet(db(), tenzin, fox.id, picture(), later(2))).toBe(true)
    let [drawn] = (await castOf(tenzin, id, later(2))).characters
    expect(drawn.sheetStatus).toBe("drawn")
    expect(drawn.sheet).toMatchObject({ kind: "image", mime: "image/png", width: 1920, height: 1080, filename: "the-fox.png" })
    expect(drawn.sheet?.url).toContain("X-Amz-Signature")
    expect(drawn.earlierSheets).toEqual([])
    expect([...s3.objects.keys()]).toEqual([expect.stringMatching(new RegExp(`^/studio-test/media/${tenzin}/.*/generated\\.png$`))])
    const [asset] = await db().select().from(mediaAssets).where(eq(mediaAssets.userId, tenzin))
    expect(asset).toMatchObject({ source: "generated", status: "ready", kind: "image" })

    await startSheet(db(), tenzin, id, fox.id, later(3))
    await finishSheet(db(), tenzin, fox.id, picture(80), later(4))
    ;[drawn] = (await castOf(tenzin, id, later(4))).characters
    expect(drawn.sheet?.bytes).toBe(80)
    expect(drawn.earlierSheets.map((sheet) => sheet.bytes)).toEqual([64])
    expect((await castOf(tenzin, id, later(4))).drawn).toBe(true)
  })

  it("waits for the look to be approved", async () => {
    const id = await story(tenzin)
    await proposeCast(db(), tenzin, id, proposal, now)
    const [fox] = (await castOf(tenzin, id)).characters
    await expect(startSheet(db(), tenzin, id, fox.id)).rejects.toThrow(/Approve the look first/)
  })

  it("records why it was not drawn, and can be tried again", async () => {
    const id = await approved(tenzin)
    const [fox] = (await castOf(tenzin, id)).characters
    const before = await creditsLeft(tenzin)
    await startSheet(db(), tenzin, id, fox.id, later(1))
    expect(await creditsLeft(tenzin)).toBe(before - PRICES.sheet)
    expect(await failSheet(db(), fox.id, "The picture model answered without a picture.", later(2))).toBe(true)
    expect((await castOf(tenzin, id, later(2))).characters[0]).toMatchObject({
      sheetStatus: "failed",
      errorMessage: "The picture model answered without a picture.",
    })
    expect(await failSheet(db(), fox.id, "again", later(3))).toBe(false)
    // What the sheet took came back with the failure, once.
    expect(await creditsLeft(tenzin)).toBe(before)
    await startSheet(db(), tenzin, id, fox.id, later(3))
    expect(await creditsLeft(tenzin)).toBe(before - PRICES.sheet)
    expect((await castOf(tenzin, id, later(3))).characters[0]).toMatchObject({ sheetStatus: "drawing", errorMessage: null })
  })

  it("reads as failed when its drawing never reported back, and lets the next one start", async () => {
    const id = await approved(tenzin)
    const [fox] = (await castOf(tenzin, id)).characters
    await startSheet(db(), tenzin, id, fox.id, now)
    expect((await castOf(tenzin, id, later(6))).characters[0]).toMatchObject({
      sheetStatus: "failed",
      errorMessage: expect.stringContaining("interrupted"),
    })
    await startSheet(db(), tenzin, id, fox.id, later(6))
    // The late picture of the first drawing is kept all the same: the member is drawing again.
    expect(await finishSheet(db(), tenzin, fox.id, picture(), later(7))).toBe(true)
  })

  it("is not kept when the member was removed while it was drawn", async () => {
    const id = await approved(tenzin)
    const [fox] = (await castOf(tenzin, id)).characters
    await startSheet(db(), tenzin, id, fox.id, later(1))
    await removeCharacter(db(), tenzin, id, fox.id)
    expect(await finishSheet(db(), tenzin, fox.id, picture(), later(2))).toBe(false)
    expect(await db().select().from(mediaAssets)).toEqual([])
    expect(s3.objects.size).toBe(0)
  })

  it("is not begun for a creator who cannot pay for it", async () => {
    const id = await approved(tenzin)
    const [fox] = (await castOf(tenzin, id)).characters
    await setCredits(tenzin, PRICES.sheet - 1)
    await expect(startSheet(db(), tenzin, id, fox.id, later(1))).rejects.toThrow(OutOfCredits)
    expect((await castOf(tenzin, id, later(1))).characters[0].sheetStatus).toBe("none")
    expect(await creditsLeft(tenzin)).toBe(PRICES.sheet - 1)
  })

  it("stops at the day's limit of pictures", async () => {
    // A day's pictures are more than a new creator's credits draw: this one has no limit.
    await db().update(users).set({ creditsUnlimited: true }).where(eq(users.id, tenzin))
    const id = await approved(tenzin)
    const [fox] = (await castOf(tenzin, id)).characters
    for (let index = 0; index < MAX_IMAGES_PER_DAY; index++) {
      await startSheet(db(), tenzin, id, fox.id, later(index))
      await finishSheet(db(), tenzin, fox.id, picture(), later(index))
    }
    await expect(startSheet(db(), tenzin, id, fox.id, later(MAX_IMAGES_PER_DAY))).rejects.toThrow(/most the studio can draw/)
    // Another creator's day is their own.
    const theirs = await approved(pema)
    const [hen] = (await castOf(pema, theirs)).characters
    await expect(startSheet(db(), pema, theirs, hen.id, later(MAX_IMAGES_PER_DAY))).resolves.toBeDefined()
  })

  it("goes with its member, and with its script, and is spared by the clean-up while it is kept", async () => {
    const id = await approved(tenzin)
    const [fox, henhouse] = (await castOf(tenzin, id)).characters
    for (const member of [fox, henhouse]) {
      await startSheet(db(), tenzin, id, member.id, later(1))
      await finishSheet(db(), tenzin, member.id, picture(), later(2))
    }
    await startSheet(db(), tenzin, id, fox.id, later(3))
    await finishSheet(db(), tenzin, fox.id, picture(), later(4))
    expect(s3.objects.size).toBe(3)

    // A day on, the sheets are old enough to be cleaned up, and are not.
    expect(await cleanUpMedia(db(), later(60 * 48))).toBe(0)
    expect(s3.objects.size).toBe(3)

    await removeCharacter(db(), tenzin, id, fox.id)
    expect(s3.objects.size).toBe(1)
    await deleteScript(db(), tenzin, id)
    expect(s3.objects.size).toBe(0)
    expect(await db().select().from(mediaAssets)).toEqual([])
  })
})
