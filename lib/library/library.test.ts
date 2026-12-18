import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { getSegmentContent, getText, LibraryError, LibraryNotConfigured, resetLibrary, searchContent } from "@/lib/library/client"
import { excerpt, readPassage, searchLibrary, splitLines, type SearchStage } from "@/lib/library/search"
import { english, hit, library, type Shelf } from "@/tests/fake-library"
import { json, stubFetch, type Seen } from "@/tests/http"

const searched = (seen: Seen[]) => seen.filter((request) => request.url.pathname === "/v2/content-search")

beforeEach(() => {
  process.env.LIBRARY_API_KEY = "library-key"
  resetLibrary()
})
afterEach(() => vi.unstubAllGlobals())

describe("the library client", () => {
  it("only reads: a GET with the key, and nothing sent", async () => {
    const seen = library({ searches: { anger: [hit("t1", ["s1", "s2"], 5.2, "vain anger")] } })

    expect(await searchContent("anger", 30)).toEqual([
      { textId: "t1", editionId: "edition-of-t1", segmentIds: ["s1", "s2"], context: "vain anger", score: 5.2 },
    ])
    await getSegmentContent("s1")
    await getText("t1").catch(() => {})

    expect(seen.map((request) => request.method)).toEqual(["GET", "GET", "GET"])
    expect(seen.every((request) => request.body === undefined)).toBe(true)
    expect(seen.every((request) => request.headers.get("X-API-Key") === "library-key")).toBe(true)
    expect(Object.fromEntries(seen[0].url.searchParams)).toEqual({ query: "anger", search_type: "similar", limit: "30" })
  })

  it("never asks for more hits than the library gives", async () => {
    const seen = library({})
    await searchContent("anger", 500)
    expect(seen[0].url.searchParams.get("limit")).toBe("100")
  })

  it("says so when it has no key", async () => {
    delete process.env.LIBRARY_API_KEY
    const seen = library({})
    await expect(searchContent("anger")).rejects.toBeInstanceOf(LibraryNotConfigured)
    expect(seen).toHaveLength(0)
  })

  it("turns a refusal, and an answer in another shape, into a LibraryError", async () => {
    library({ searches: { anger: 503 }, texts: { t1: { title: {}, language: "en" } } })
    await expect(searchContent("anger")).rejects.toMatchObject({ name: "LibraryError", status: 503 })
    await expect(getText("t1")).rejects.toBeInstanceOf(LibraryError)

    stubFetch([["content-search", json({ hits: [] })]])
    await expect(searchContent("anger")).rejects.toThrow("not in the expected form")
  })

  it("asks for a text once, and again only after a failure", async () => {
    const shelf: Shelf = { texts: { t1: 500 } }
    const seen = library(shelf)

    await expect(getText("t1")).rejects.toBeInstanceOf(LibraryError)
    shelf.texts!.t1 = { title: { bo: "བདེ་བ", en: "On Happiness" }, language: "en" }
    const [first, second] = await Promise.all([getText("t1"), getText("t1")])
    await getText("t1")

    expect(first).toEqual({ id: "t1", title: "On Happiness", language: "en" })
    expect(second).toBe(first)
    expect(seen).toHaveLength(2)
  })

  it("takes a title in the language the library has when there is none in English", async () => {
    library({ texts: { t1: { title: { bo: "བདེ་བ" }, language: "bo" } } })
    expect(await getText("t1")).toEqual({ id: "t1", title: "བདེ་བ", language: "bo" })
  })
})

describe("searching the library", () => {
  it("asks each query once, tidied: no blanks, no repeats, six at most", async () => {
    const seen = library({})
    const result = await searchLibrary(["  anger ", "Anger", "", "loving   kindness", "a", "b", "c", "d", "e"])

    expect(searched(seen).map((request) => request.url.searchParams.get("query"))).toEqual(["anger", "loving kindness", "a", "b", "c", "d"])
    expect(result.passages).toEqual([])
    expect(result.queries).toHaveLength(6)
  })

  it("gives back the whole passage, line by line, with its title and number", async () => {
    library({
      searches: { fire: [hit("t1", ["s1", "s2"], 5, "coming together,Fire cannot be.")] },
      texts: { t1: english("The Exposition on the Universal Gateway") },
      segments: {
        s1: { lines: ["Without these materials coming together,", "Fire cannot be."], reference: "1-86" },
        s2: { lines: ["Likewise, from unpleasant words", "Arises vain anger;"], reference: "1-87" },
      },
    })

    expect((await searchLibrary(["fire"])).passages).toEqual([
      {
        segmentIds: ["s1", "s2"],
        textId: "t1",
        editionId: "edition-of-t1",
        title: "The Exposition on the Universal Gateway",
        reference: "1-86",
        text: "Without these materials coming together,\nFire cannot be.\nLikewise, from unpleasant words\nArises vain anger;",
        query: "fire",
      },
    ])
  })

  it("says how each stage went, and the requests it sent", async () => {
    library({
      searches: { fire: [hit("t1", ["s1", "s2"]), hit("t1", ["s3"]), hit("tibetan", ["s4"])], "how to make fire": [] },
      texts: { t1: english("On Fire"), tibetan: { title: { bo: "མེ" }, language: "bo" } },
    })
    const stages: SearchStage[] = []
    const { passages, reading } = await searchLibrary(["fire", "how to make fire"], (stage) => stages.push(stage))

    const ms = expect.any(Number)
    expect(stages).toEqual([
      {
        type: "matched",
        queries: [
          { query: "fire", hits: 3 },
          { query: "how to make fire", hits: 0 },
        ],
        requests: 2,
        ms,
      },
      // Three places, two texts asked after once each; the two passages in English are from one of them.
      { type: "chosen", passages: 2, texts: 1, requests: 2, ms },
    ])
    expect(passages).toHaveLength(2)
    // Three segments, each asked for its words and its lines; the text is not asked for again.
    expect(reading).toEqual({ requests: 6, ms })
  })

  it("says what was asked before it gives up on a library that answered nothing", async () => {
    library({ searches: { hatred: 500 } })
    const stages: SearchStage[] = []
    await expect(searchLibrary(["hatred"], (stage) => stages.push(stage))).rejects.toBeInstanceOf(LibraryError)
    expect(stages).toMatchObject([{ type: "matched", queries: [{ query: "hatred", hits: 0, failed: true }] }])
  })

  it("deals the queries out in turn, whatever their scores", async () => {
    library({
      searches: {
        joy: [hit("t1", ["j1"], 2), hit("t2", ["j2"], 1.9)],
        "loving kindness": [hit("t3", ["k1"], 11), hit("t4", ["k2"], 10)],
      },
      texts: { t1: english("One"), t2: english("Two"), t3: english("Three"), t4: english("Four") },
    })

    const { passages } = await searchLibrary(["joy", "loving kindness"])
    expect(passages.map((passage) => [passage.query, passage.segmentIds[0]])).toEqual([
      ["joy", "j1"],
      ["loving kindness", "k1"],
      ["joy", "j2"],
      ["loving kindness", "k2"],
    ])
  })

  it("keeps to texts in English that the library can name", async () => {
    library({
      searches: { happiness: [hit("tibetan", ["s1"]), hit("unknown", ["s2"]), hit("broken", ["s3"]), hit("english", ["s4"])] },
      texts: { tibetan: { title: { bo: "བདེ་བ" }, language: "bo" }, broken: 500, english: english("On Happiness") },
    })

    const { passages, queries } = await searchLibrary(["happiness"])
    expect(passages.map((passage) => passage.textId)).toEqual(["english"])
    expect(queries).toEqual([{ query: "happiness", hits: 4 }])
  })

  it("takes three passages from one text at most, and no segment twice", async () => {
    library({
      searches: {
        happiness: [hit("t1", ["a"]), hit("t1", ["b"]), hit("t1", ["c"]), hit("t1", ["d"]), hit("t2", ["e", "f"])],
        joy: [hit("t2", ["f", "g"]), hit("t2", ["h"])],
      },
      texts: { t1: english("One"), t2: english("Two") },
    })

    const { passages } = await searchLibrary(["happiness", "joy"])
    // Dealt in turn: a, f+g, b, h, c, then d (a fourth from t1) and e+f (f is taken) are passed over.
    expect(passages.map((passage) => passage.segmentIds.join("+"))).toEqual(["a", "f+g", "b", "h", "c"])
  })

  it("stops at twelve passages", async () => {
    const many = Array.from({ length: 30 }, (_, index) => hit(`t${index}`, [`s${index}`]))
    library({ searches: { mind: many }, texts: Object.fromEntries(many.map((one) => [one.text_id, english(one.text_id)])) })

    const { passages } = await searchLibrary(["mind"])
    expect(passages.map((passage) => passage.textId)).toEqual(Array.from({ length: 12 }, (_, index) => `t${index}`))
  })

  it("leaves out a passage it could not read whole", async () => {
    library({
      searches: { anger: [hit("t1", ["s1", "gone"]), hit("t1", ["s2"])] },
      texts: { t1: english("One") },
      segments: { gone: 404 },
    })
    expect((await searchLibrary(["anger"])).passages.map((passage) => passage.segmentIds)).toEqual([["s2"]])
  })

  it("tells finding nothing from not being answered, and gives up only when nothing was answered", async () => {
    const shelf: Shelf = {
      searches: { anger: [hit("t1", ["s1"])], "how to deal with anger": [], hatred: 500 },
      texts: { t1: english("One") },
    }
    library(shelf)

    const result = await searchLibrary(["anger", "how to deal with anger", "hatred"])
    expect(result.queries).toEqual([
      { query: "anger", hits: 1 },
      { query: "how to deal with anger", hits: 0 },
      { query: "hatred", hits: 0, failed: true },
    ])
    expect(result.passages).toHaveLength(1)

    await expect(searchLibrary(["hatred"])).rejects.toMatchObject({ name: "LibraryError", status: 500 })
  })

  it("does not search without a key", async () => {
    delete process.env.LIBRARY_API_KEY
    const seen = library({})
    await expect(searchLibrary(["anger"])).rejects.toBeInstanceOf(LibraryNotConfigured)
    expect(seen).toHaveLength(0)
  })
})

describe("a segment's lines", () => {
  const spans = (...lengths: number[]) => {
    let at = 19_679
    return lengths.map((length) => ({ start: at, end: (at += length) }))
  }

  it("are put back where the library says they break", () => {
    expect(splitLines("through the meetingOf the grinding stick", spans(19, 21))).toEqual(["through the meeting", "Of the grinding stick"])
  })

  it("count a character outside the basic plane as one, as the library does", () => {
    expect(splitLines("𑀩𑀼𑀤𑁆𑀥one two", spans(5, 7))).toEqual(["𑀩𑀼𑀤𑁆𑀥", "one two"])
  })

  it("are left alone when the numbers do not fit the words", () => {
    expect(splitLines("one two three", spans(3, 4))).toEqual(["one two three"])
    expect(splitLines("one two three", [])).toEqual(["one two three"])
    expect(splitLines("  ", spans(1, 1))).toEqual([])
  })
})

describe("a long passage", () => {
  const line = (name: string) => `${name} ${"x".repeat(396)}`
  const lines = ["one", "two", "three", "four", "five", "six", "seven", "eight"].map(line)

  it("is handed over whole when it fits", () => {
    expect(excerpt(["a", "b"], "b")).toBe("a\nb")
  })

  it("is cut to the lines around what the search matched, and says where it was cut", () => {
    // The context runs from the end of "five" into "six"; its middle is in "six".
    const context = `${"x".repeat(40)}six ${"x".repeat(120)}`
    // It reads on to the end first, then back as far as there is room for.
    expect(excerpt(lines, context).split("\n")).toEqual(["[…]", ...lines.slice(4)])
  })

  it("starts from the top when the match cannot be placed", () => {
    const cut = excerpt(lines, "nowhere to be found").split("\n")
    expect(cut).toEqual([...lines.slice(0, 4), "[…]"])
  })
})

describe("a passage named by what it is", () => {
  it("is read again whole, as a search would read it", async () => {
    library({
      texts: { dhp: english("The Dhammapada") },
      segments: {
        s1: { lines: ["Hatred is never appeased by hatred."], reference: "1-5" },
        s2: { lines: ["By love alone is it appeased."] },
      },
    })
    expect(await readPassage({ textId: "dhp", editionId: "ed-dhp", segmentIds: ["s1", "s2"] })).toEqual({
      textId: "dhp",
      editionId: "ed-dhp",
      segmentIds: ["s1", "s2"],
      title: "The Dhammapada",
      reference: "1-5",
      text: "Hatred is never appeased by hatred.\nBy love alone is it appeased.",
      query: "",
    })
  })

  it("is nothing when the library will not give it, or there is no library", async () => {
    library({ texts: { dhp: english("The Dhammapada") }, segments: { s1: 404 } })
    expect(await readPassage({ textId: "dhp", editionId: "ed-dhp", segmentIds: ["s1"] })).toBeNull()
    expect(await readPassage({ textId: "nowhere", editionId: "ed", segmentIds: ["s2"] })).toBeNull()

    delete process.env.LIBRARY_API_KEY
    const seen = library({})
    expect(await readPassage({ textId: "dhp", editionId: "ed-dhp", segmentIds: ["s1"] })).toBeNull()
    expect(seen).toHaveLength(0)
  })
})
