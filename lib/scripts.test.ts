import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { scripts, users } from "@/lib/db/schema"
import { MAX_RUNS_PER_DAY, type Brief, type Review, type ScriptSource } from "@/lib/script/rules"
import {
  copyScript,
  deleteScript,
  failScript,
  finishBrief,
  finishReview,
  finishScript,
  getScript,
  listDirectory,
  listDirectoryTags,
  listScripts,
  reviseScript,
  saveScript,
  ScriptError,
  shareScript,
  startFromBrief,
  startReview,
  startScript,
  unshareScript,
  type RunResult,
} from "@/lib/scripts"
import { findOrCreateUser } from "@/lib/users"

let tenzin: string
let pema: string
const now = new Date("2026-12-14T10:00:00Z")
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)

const source: ScriptSource = {
  key: "p1",
  title: "The Dhammapada",
  reference: "1-5",
  text: "Hatred is never appeased by hatred in this world.",
  textId: "text-1",
  editionId: "edition-1",
  segmentIds: ["segment-1"],
}
const written = (over: Partial<RunResult> = {}): RunResult => ({
  title: "Putting anger down",
  body: "# Putting anger down\n\nHatred is never appeased by hatred. [[p1]]\n\nSo we begin with patience.",
  language: "en",
  sources: [source],
  tags: ["Anger", "patience"],
  review: null,
  model: "test:model",
  usage: { inputTokens: 1200, outputTokens: 300 },
  ...over,
})

const brief: Brief = {
  meaning: "A fox learns that a kept promise is worth more than a quick meal.",
  character: "A young fox who wants to be trusted by the farm animals.",
  setting: "A farm at the edge of a forest, late summer.",
  beats: {
    hook: "The fox slips into the henhouse at night, and a hen asks it to wait until morning.",
    conflict: "The fox is hungry, and the other foxes laugh at a fox that waits.",
    journey: "It waits one night, then two, and the hunger grows.",
    turningPoint: "On the third morning the hen leads it to the fallen apples it had never seen.",
    transformation: "The fox shares the apples with the foxes that laughed.",
    lesson: "What is given freely feeds more than what is taken.",
  },
  teaching: "Generosity (dana), the first of the perfections.",
}
const review: Review = {
  understood: "A fox promises a hen to wait, and is fed in the end by waiting.",
  verdict: "pass",
  notes: [{ scene: 2, problem: "The other foxes appear with no introduction.", fix: "Give them a line in the first scene.", sure: true }],
}

/** A planned script of `userId`'s, `briefed`. */
async function planned(userId: string, at = now) {
  const id = await startScript(db(), userId, { prompt: "a story about a fox and a promise", durationSeconds: 120 }, at)
  await finishBrief(db(), id, { brief, passages: [source], model: "test:model", usage: { inputTokens: 500, outputTokens: 200 } }, at)
  return id
}

/** A finished script of `userId`'s. */
async function ready(userId: string, at = now, over: Partial<RunResult> = {}) {
  const id = await startScript(db(), userId, { prompt: "a script on anger", durationSeconds: 120 }, at)
  await finishScript(db(), id, written(over), at)
  return id
}

beforeEach(async () => {
  await db().delete(users)
  tenzin = (await findOrCreateUser(db(), { uid: "uid-tenzin", email: "tenzin@example.com", name: "Tenzin", picture: null })).id
  pema = (await findOrCreateUser(db(), { uid: "uid-pema", email: "pema@example.com", name: "Pema", picture: null })).id
})
afterAll(async () => {
  await db().$client.end()
})

describe("a run", () => {
  it("opens a script that is being written, and closes it with what was written", async () => {
    const id = await startScript(db(), tenzin, { prompt: "  a script on anger  ", durationSeconds: 120 }, now)
    expect(await getScript(db(), tenzin, id, now)).toMatchObject({
      status: "generating",
      prompt: "a script on anger",
      body: "",
      mine: true,
    })

    expect(await finishScript(db(), id, written(), later(1))).toBe(true)
    expect(await getScript(db(), tenzin, id, later(1))).toMatchObject({
      status: "ready",
      title: "Putting anger down",
      language: "en",
      sources: [source],
      tags: ["anger", "patience"],
      shared: false,
      authorName: "Tenzin",
      errorMessage: null,
    })
  })

  it("refuses a request that is empty, too long, or for a length that is not on the slider", async () => {
    await expect(startScript(db(), tenzin, { prompt: "   ", durationSeconds: 120 }, now)).rejects.toThrow(ScriptError)
    await expect(startScript(db(), tenzin, { prompt: "x".repeat(2_001), durationSeconds: 120 }, now)).rejects.toThrow(/under 2,000/)
    await expect(startScript(db(), tenzin, { prompt: "anger", durationSeconds: 45 }, now)).rejects.toThrow(/slider/)
    expect(await listScripts(db(), tenzin)).toEqual([])
  })

  it("runs one at a time for a creator, and does not hold another creator up", async () => {
    await startScript(db(), tenzin, { prompt: "anger", durationSeconds: 120 }, now)
    await expect(startScript(db(), tenzin, { prompt: "joy", durationSeconds: 120 }, later(1))).rejects.toThrow(/still being written/)
    await expect(startScript(db(), pema, { prompt: "joy", durationSeconds: 120 }, later(1))).resolves.toBeTypeOf("string")
  })

  it("lets only one of two requests made at once through", async () => {
    const both = await Promise.allSettled([
      startScript(db(), tenzin, { prompt: "anger", durationSeconds: 120 }, now),
      startScript(db(), tenzin, { prompt: "joy", durationSeconds: 120 }, now),
    ])
    expect(both.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"])
  })

  it("reads a run that never reported back as failed, and lets the next one start", async () => {
    const id = await startScript(db(), tenzin, { prompt: "anger", durationSeconds: 120 }, now)
    expect((await getScript(db(), tenzin, id, later(9)))?.status).toBe("generating")
    const stale = await getScript(db(), tenzin, id, later(11))
    expect(stale).toMatchObject({ status: "failed" })
    expect(stale?.errorMessage).toMatch(/interrupted/)
    expect((await listScripts(db(), tenzin, 10, later(11)))[0].status).toBe("failed")
    await expect(startScript(db(), tenzin, { prompt: "joy", durationSeconds: 120 }, later(11))).resolves.toBeTypeOf("string")
  })

  it("stops at the day's limit, and starts again as the day moves on", async () => {
    for (let run = 0; run < MAX_RUNS_PER_DAY; run++) await ready(tenzin, later(run))
    await expect(startScript(db(), tenzin, { prompt: "one more", durationSeconds: 120 }, later(60))).rejects.toThrow(/in 24 hours/)
    // A day after the first run, the first run no longer counts.
    await expect(startScript(db(), tenzin, { prompt: "one more", durationSeconds: 120 }, later(24 * 60 + 1))).resolves.toBeTypeOf("string")
  })

  it("does not count copies as runs", async () => {
    const shared = await ready(pema)
    await shareScript(db(), pema, shared, ["anger"], now)
    for (let copy = 0; copy < MAX_RUNS_PER_DAY; copy++) await copyScript(db(), tenzin, shared, later(copy))
    await expect(startScript(db(), tenzin, { prompt: "my own", durationSeconds: 120 }, later(60))).resolves.toBeTypeOf("string")
  })

  it("records why a run failed, for its owner", async () => {
    const id = await startScript(db(), tenzin, { prompt: "anger", durationSeconds: 120 }, now)
    expect(await failScript(db(), id, "The model did not answer.", later(1))).toBe(true)
    expect(await getScript(db(), tenzin, id, later(1))).toMatchObject({ status: "failed", errorMessage: "The model did not answer." })
  })

  it("closes a run once: a second ending changes nothing", async () => {
    const id = await ready(tenzin)
    expect(await failScript(db(), id, "late", later(1))).toBe(false)
    expect(await finishScript(db(), id, written({ title: "Again" }), later(1))).toBe(false)
    expect(await getScript(db(), tenzin, id, later(1))).toMatchObject({ status: "ready", title: "Putting anger down" })
  })

  it("ends quietly when the script was deleted while it was being written", async () => {
    const id = await startScript(db(), tenzin, { prompt: "anger", durationSeconds: 120 }, now)
    await deleteScript(db(), tenzin, id)
    expect(await finishScript(db(), id, written(), later(1))).toBe(false)
  })

  it("gives a script without a title one, and keeps a title to its length", async () => {
    const untitled = await ready(tenzin, now, { title: "  " })
    expect((await getScript(db(), tenzin, untitled, now))?.title).toBe("Untitled script")
    const long = await ready(tenzin, later(1), { title: "x".repeat(400) })
    expect((await getScript(db(), tenzin, long, later(1)))?.title).toHaveLength(150)
  })
})

describe("a story in stages", () => {
  it("plans first: the row waits, briefed, with the plan and the passages the planner read", async () => {
    const id = await startScript(db(), tenzin, { prompt: "a story about a fox and a promise", durationSeconds: 120 }, now)
    expect(await finishBrief(db(), id, { brief, passages: [source], model: "test:model", usage: {} }, later(1))).toBe(true)
    expect(await getScript(db(), tenzin, id, later(1))).toMatchObject({
      status: "briefed",
      brief,
      body: "",
      sources: [source],
      review: null,
      revisedFromId: null,
      revisedIntoIds: [],
    })
    // Planned, the row is no longer a run going on: the next can start.
    await expect(startScript(db(), tenzin, { prompt: "another", durationSeconds: 120 }, later(2))).resolves.toBeTypeOf("string")
    // And its card begins with what the story means.
    const [card] = await listScripts(db(), tenzin, 10, later(2))
    expect(card).toMatchObject({ status: "generating" })
    expect((await listScripts(db(), tenzin, 10, later(2)))[1]).toMatchObject({ status: "briefed", excerpt: brief.meaning })
  })

  it("writes from the plan as the creator edited it, with the passages, and keeps the review", async () => {
    // (The review is kept where the writer hands one over; the route hands none, since a script is reviewed only on request.)
    const id = await planned(tenzin)
    const edited = { ...brief, meaning: "A fox learns that patience feeds." }
    const writing = await startFromBrief(db(), tenzin, id, edited, later(1))
    expect(writing).toEqual({
      id,
      prompt: "a story about a fox and a promise",
      durationSeconds: 120,
      brief: edited,
      passages: [source],
      revision: null,
    })
    expect((await getScript(db(), tenzin, id, later(1)))?.status).toBe("generating")
    // The writing is the same run: one row, so one of the day's runs.
    await expect(startScript(db(), tenzin, { prompt: "another", durationSeconds: 120 }, later(2))).rejects.toThrow(/still being written/)

    await finishScript(db(), id, written({ review }), later(3))
    expect(await getScript(db(), tenzin, id, later(3))).toMatchObject({ status: "ready", brief: edited, review })
    // A failed planning keeps the plan it never got.
    const otherId = await startScript(db(), pema, { prompt: "a story", durationSeconds: 120 }, now)
    await failScript(db(), otherId, "The model stopped answering.", later(1))
    expect(await getScript(db(), pema, otherId, later(1))).toMatchObject({ status: "failed", brief: null })
  })

  it("reviews a finished script of the creator's own, on request, and keeps the latest review", async () => {
    const id = await planned(tenzin)
    // Not finished: nothing to review yet.
    await expect(startReview(db(), tenzin, id)).rejects.toThrow(/Only a finished script of yours/)
    await startFromBrief(db(), tenzin, id, brief, later(1))
    await finishScript(db(), id, written(), later(2))
    expect((await getScript(db(), tenzin, id, later(2)))?.review).toBeNull()

    // The reviewer is given the words as they are now, and the review is kept.
    await saveScript(db(), tenzin, id, { title: "The fox who waited", body: "The fox waited, and the hen kept her word." }, later(3))
    expect(await startReview(db(), tenzin, id)).toEqual({
      id,
      title: "The fox who waited",
      body: "The fox waited, and the hen kept her word.",
    })
    expect(await finishReview(db(), id, review, later(4))).toBe(true)
    expect((await getScript(db(), tenzin, id, later(4)))?.review).toEqual(review)
    // The next review takes its place.
    const again = { ...review, verdict: "fail" as const }
    await finishReview(db(), id, again, later(5))
    expect((await getScript(db(), tenzin, id, later(5)))?.review).toEqual(again)
    // Someone else's script, shared or not, is not theirs to review.
    await shareScript(db(), tenzin, id, ["generosity"], later(6))
    await expect(startReview(db(), pema, id)).rejects.toThrow(/Only a finished script of yours/)
    // A review of a script that is gone is not kept anywhere.
    await deleteScript(db(), tenzin, id)
    expect(await finishReview(db(), id, review, later(7))).toBe(false)
  })

  it("writes again from a plan whose writing failed, and from nothing else", async () => {
    const id = await planned(tenzin)
    await startFromBrief(db(), tenzin, id, brief, later(1))
    await failScript(db(), id, "The model stopped answering.", later(2))
    expect(await getScript(db(), tenzin, id, later(2))).toMatchObject({ status: "failed", brief })
    await expect(startFromBrief(db(), tenzin, id, brief, later(3))).resolves.toMatchObject({ id, brief })

    // Not a finished script, not a plan that never came, not another creator's plan.
    const finished = await ready(pema)
    await expect(startFromBrief(db(), pema, finished, brief, later(4))).rejects.toThrow(/not waiting to be written/)
    const unplanned = await startScript(db(), pema, { prompt: "a story", durationSeconds: 120 }, later(4))
    await failScript(db(), unplanned, "The model stopped answering.", later(5))
    await expect(startFromBrief(db(), pema, unplanned, brief, later(6))).rejects.toThrow(/not waiting to be written/)
    const theirs = await planned(pema, later(7))
    await expect(startFromBrief(db(), tenzin, theirs, brief, later(8))).rejects.toThrow(ScriptError)
    expect((await getScript(db(), pema, theirs, later(8)))?.status).toBe("briefed")
  })

  it("revises a finished script as a new script, with the same plan, that names the one it revised", async () => {
    const id = await planned(tenzin)
    await startFromBrief(db(), tenzin, id, brief, later(1))
    await finishScript(db(), id, written({ review }), later(2))

    const writing = await reviseScript(db(), tenzin, id, "  Let the hen keep her word on screen.  ", later(3))
    expect(writing).toMatchObject({
      prompt: "a story about a fox and a promise",
      durationSeconds: 120,
      brief,
      passages: [],
      revision: { body: written().body, review, notes: "Let the hen keep her word on screen." },
    })
    expect(writing.id).not.toBe(id)
    await finishScript(db(), writing.id, written({ body: "The fox waited, and the hen kept her word." }), later(4))

    expect(await getScript(db(), tenzin, writing.id, later(4))).toMatchObject({
      status: "ready",
      brief,
      revisedFromId: id,
      revisedIntoIds: [],
    })
    expect(await getScript(db(), tenzin, id, later(4))).toMatchObject({
      status: "ready",
      revisedFromId: null,
      revisedIntoIds: [writing.id],
    })
    // The revision is a run of the day, and the two are listed as two.
    expect((await listScripts(db(), tenzin, 10, later(4))).map((card) => card.id)).toEqual([writing.id, id])
  })

  it("revises only a finished script of one's own, and counts a revision as a run", async () => {
    const unfinished = await planned(tenzin)
    await expect(reviseScript(db(), tenzin, unfinished, "", later(1))).rejects.toThrow(/Only a finished script/)
    const theirs = await ready(pema)
    await shareScript(db(), pema, theirs, ["anger"], now)
    await expect(reviseScript(db(), tenzin, theirs, "", later(1))).rejects.toThrow(/Only a finished script/)
    const own = await ready(tenzin, later(2))
    await expect(reviseScript(db(), tenzin, own, "x".repeat(2_001), later(3))).rejects.toThrow(/under 2,000/)

    for (let run = 0; run < MAX_RUNS_PER_DAY - 2; run++) await ready(tenzin, later(10 + run))
    await expect(reviseScript(db(), tenzin, own, "", later(60))).rejects.toThrow(/in 24 hours/)
  })

  it("a revision that failed or is being written is listed from the earlier script as it stands", async () => {
    const id = await ready(tenzin)
    const going = await reviseScript(db(), tenzin, id, "", later(1))
    expect((await getScript(db(), tenzin, id, later(1)))?.revisedIntoIds).toEqual([going.id])
    await failScript(db(), going.id, "The model stopped answering.", later(2))
    expect((await getScript(db(), tenzin, id, later(2)))?.revisedIntoIds).toEqual([])
  })

  it("keeps the review and the plan to the owner, and the plan with a copy", async () => {
    const id = await planned(tenzin)
    await startFromBrief(db(), tenzin, id, brief, later(1))
    await finishScript(db(), id, written({ review }), later(2))
    await shareScript(db(), tenzin, id, ["generosity"], later(3))

    expect(await getScript(db(), pema, id, later(3))).toMatchObject({ brief, review: null, revisedFromId: null, revisedIntoIds: [] })
    const copy = await copyScript(db(), pema, id, later(4))
    expect(await getScript(db(), pema, copy, later(4))).toMatchObject({ brief, review: null, status: "ready" })
  })
})

describe("one's own scripts", () => {
  it("lists them newest first, with how each begins", async () => {
    const first = await ready(tenzin, now)
    const second = await ready(tenzin, later(5), { title: "On joy", body: "Joy is **not** far away. [[p1]]" })
    await ready(pema, later(6))

    const list = await listScripts(db(), tenzin, 10, later(10))
    expect(list.map((script) => script.id)).toEqual([second, first])
    expect(list[0]).toMatchObject({
      title: "On joy",
      excerpt: "Joy is not far away.",
      status: "ready",
      shared: false,
      at: later(5).toISOString(),
    })
    expect(list[1].excerpt).toBe("Putting anger down Hatred is never appeased by hatred. So we begin with patience.")
  })

  it("names a script that has no title yet by what was asked for", async () => {
    await startScript(db(), tenzin, { prompt: "a script on anger", durationSeconds: 120 }, now)
    expect((await listScripts(db(), tenzin, 10, now))[0]).toMatchObject({ title: "a script on anger", status: "generating", excerpt: "" })
  })

  it("shortens a long beginning", async () => {
    await ready(tenzin, now, { body: "word ".repeat(400) })
    const [{ excerpt }] = await listScripts(db(), tenzin, 10, now)
    expect(excerpt.endsWith("…")).toBe(true)
    expect(excerpt.length).toBeLessThanOrEqual(221)
  })

  it("saves the owner's edits", async () => {
    const id = await ready(tenzin)
    await saveScript(db(), tenzin, id, { title: " A new title ", body: "A new body." }, later(2))
    expect(await getScript(db(), tenzin, id, later(2))).toMatchObject({
      title: "A new title",
      body: "A new body.",
      updatedAt: later(2).toISOString(),
      // The passages stay, cited or not: the page shows the cited ones.
      sources: [source],
    })
  })

  it("refuses an edit that leaves no title or no text", async () => {
    const id = await ready(tenzin)
    await expect(saveScript(db(), tenzin, id, { title: " ", body: "Text" })).rejects.toThrow(/title/)
    await expect(saveScript(db(), tenzin, id, { title: "Title", body: "  \n" })).rejects.toThrow(/empty/)
    await expect(saveScript(db(), tenzin, id, { title: "Title", body: "x".repeat(40_001) })).rejects.toThrow(/too long/)
  })

  it("does not let anyone else edit or delete a script, shared or not", async () => {
    const id = await ready(tenzin)
    await shareScript(db(), tenzin, id, ["anger"], now)
    await expect(saveScript(db(), pema, id, { title: "Mine now", body: "Taken." })).rejects.toThrow(ScriptError)
    await deleteScript(db(), pema, id)
    await unshareScript(db(), pema, id)
    await expect(shareScript(db(), pema, id, ["taken"], now)).rejects.toThrow(ScriptError)
    expect(await getScript(db(), tenzin, id, now)).toMatchObject({ title: "Putting anger down", shared: true, tags: ["anger"] })
  })

  it("does not edit a script that was never finished", async () => {
    const id = await startScript(db(), tenzin, { prompt: "anger", durationSeconds: 120 }, now)
    await expect(saveScript(db(), tenzin, id, { title: "Title", body: "Text" })).rejects.toThrow(/never finished/)
  })

  it("deletes a script", async () => {
    const id = await ready(tenzin)
    await deleteScript(db(), tenzin, id)
    expect(await getScript(db(), tenzin, id, now)).toBeNull()
  })

  it("goes with its owner", async () => {
    await ready(tenzin)
    await db().delete(users).where(eq(users.id, tenzin))
    expect(await db().select().from(scripts)).toEqual([])
  })
})

describe("sharing", () => {
  it("keeps a script to its owner until it is shared", async () => {
    const id = await ready(tenzin)
    expect(await getScript(db(), pema, id, now)).toBeNull()
    expect(await listDirectory(db())).toEqual([])
    await expect(copyScript(db(), pema, id, now)).rejects.toThrow(/no longer shared/)
  })

  it("shows a shared script to another creator, without what its owner asked for", async () => {
    const id = await ready(tenzin)
    await shareScript(db(), tenzin, id, ["Anger", "#Patience"], later(1))

    expect(await getScript(db(), pema, id, later(2))).toMatchObject({
      title: "Putting anger down",
      shared: true,
      mine: false,
      prompt: null,
      authorName: "Tenzin",
      tags: ["anger", "patience"],
      sources: [source],
    })
    expect(await getScript(db(), tenzin, id, later(2))).toMatchObject({ mine: true, prompt: "a script on anger" })
  })

  it("needs a finished script and at least one tag", async () => {
    const id = await ready(tenzin)
    await expect(shareScript(db(), tenzin, id, [" ", "#"], now)).rejects.toThrow(/at least one tag/)
    const unfinished = await startScript(db(), tenzin, { prompt: "joy", durationSeconds: 120 }, later(1))
    await expect(shareScript(db(), tenzin, unfinished, ["joy"], later(1))).rejects.toThrow(/finished/)
    expect(await listDirectory(db())).toEqual([])
  })

  it("changes the tags of a shared script without moving it up the directory", async () => {
    const older = await ready(tenzin, now)
    const newer = await ready(pema, later(1))
    await shareScript(db(), tenzin, older, ["anger"], later(2))
    await shareScript(db(), pema, newer, ["anger"], later(3))
    await shareScript(db(), tenzin, older, ["anger", "forgiveness"], later(4))

    const directory = await listDirectory(db())
    expect(directory.map((script) => script.id)).toEqual([newer, older])
    expect(directory[1]).toMatchObject({ tags: ["anger", "forgiveness"], at: later(2).toISOString(), authorName: "Tenzin" })
  })

  it("takes an unshared script out of the directory and away from others", async () => {
    const id = await ready(tenzin)
    await shareScript(db(), tenzin, id, ["anger"], now)
    await unshareScript(db(), tenzin, id, later(1))
    expect(await listDirectory(db())).toEqual([])
    expect(await getScript(db(), pema, id, later(1))).toBeNull()
    // The tags wait for the next time.
    expect(await getScript(db(), tenzin, id, later(1))).toMatchObject({ shared: false, tags: ["anger"] })
  })

  it("names a creator who has no name without their email", async () => {
    const nameless = (await findOrCreateUser(db(), { uid: "uid-nameless", email: "nameless@example.com", name: null, picture: null })).id
    const id = await ready(nameless)
    await shareScript(db(), nameless, id, ["anger"], now)
    expect((await getScript(db(), pema, id, now))?.authorName).toBe("A creator")
    expect(JSON.stringify(await listDirectory(db()))).not.toContain("nameless@example.com")
  })
})

describe("the directory", () => {
  it("finds shared scripts by tag, however the tag is typed", async () => {
    const anger = await ready(tenzin, now)
    const joy = await ready(pema, later(1), { title: "On joy" })
    await shareScript(db(), tenzin, anger, ["anger", "patience"], later(2))
    await shareScript(db(), pema, joy, ["joy", "patience"], later(3))

    expect((await listDirectory(db(), { tag: " #Anger " })).map((script) => script.id)).toEqual([anger])
    expect((await listDirectory(db(), { tag: "patience" })).map((script) => script.id)).toEqual([joy, anger])
    expect(await listDirectory(db(), { tag: "compassion" })).toEqual([])
    expect(await listDirectory(db(), { tag: "#" })).toEqual([])
    expect((await listDirectory(db(), { limit: 1 })).map((script) => script.id)).toEqual([joy])
  })

  it("counts the tags of shared scripts only, the most used first", async () => {
    const one = await ready(tenzin, now)
    const two = await ready(pema, later(1))
    const kept = await ready(pema, later(2))
    await shareScript(db(), tenzin, one, ["anger", "patience"], later(3))
    await shareScript(db(), pema, two, ["patience", "joy"], later(3))
    await shareScript(db(), pema, kept, ["secret"], later(3))
    await unshareScript(db(), pema, kept, later(4))

    expect(await listDirectoryTags(db())).toEqual([
      { tag: "patience", count: 2 },
      { tag: "anger", count: 1 },
      { tag: "joy", count: 1 },
    ])
    expect(await listDirectoryTags(db(), 1)).toEqual([{ tag: "patience", count: 2 }])
  })
})

describe("starting from a shared script", () => {
  it("makes a private copy with the text, its sources and its tags, and not the request", async () => {
    const original = await ready(tenzin)
    await shareScript(db(), tenzin, original, ["anger"], now)
    const copy = await copyScript(db(), pema, original, later(5))

    expect(copy).not.toBe(original)
    expect(await getScript(db(), pema, copy, later(5))).toMatchObject({
      title: "Putting anger down",
      body: written().body,
      sources: [source],
      tags: ["anger"],
      status: "ready",
      shared: false,
      mine: true,
      prompt: "",
      authorName: "Pema",
    })
    expect(await getScript(db(), tenzin, copy, later(5))).toBeNull()
    expect((await listDirectory(db())).map((script) => script.id)).toEqual([original])
  })

  it("leaves the copy alone when the original is edited, unshared or deleted", async () => {
    const original = await ready(tenzin)
    await shareScript(db(), tenzin, original, ["anger"], now)
    const copy = await copyScript(db(), pema, original, later(1))

    await saveScript(db(), tenzin, original, { title: "Changed", body: "Changed." }, later(2))
    await deleteScript(db(), tenzin, original)
    expect(await getScript(db(), pema, copy, later(3))).toMatchObject({ title: "Putting anger down", status: "ready" })
  })

  it("copies one's own script, request and all", async () => {
    const original = await ready(tenzin)
    const copy = await copyScript(db(), tenzin, original, later(1))
    expect(await getScript(db(), tenzin, copy, later(1))).toMatchObject({ prompt: "a script on anger", shared: false })
  })

  it("does not copy a script that is not finished", async () => {
    const id = await startScript(db(), tenzin, { prompt: "anger", durationSeconds: 120 }, now)
    await expect(copyScript(db(), tenzin, id, now)).rejects.toThrow(ScriptError)
  })
})
