import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { scripts, users } from "@/lib/db/schema"
import { MAX_RUNS_PER_DAY, type ScriptSource } from "@/lib/script/rules"
import {
  copyScript,
  deleteScript,
  failScript,
  finishScript,
  getScript,
  listDirectory,
  listDirectoryTags,
  listScripts,
  saveScript,
  ScriptError,
  shareScript,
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
  url: "https://example.org/dhammapada",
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
  model: "test:model",
  usage: { inputTokens: 1200, outputTokens: 300 },
  ...over,
})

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
