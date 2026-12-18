import { MockLanguageModelV4 } from "ai/test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { resetLibrary } from "@/lib/library/client"
import { findPassages, MAX_FOUND } from "@/lib/script/agents/finder"
import { RunError, type RunEvent } from "@/lib/script/agents/run"
import { english, hit, library, type Shelf } from "@/tests/fake-library"

/* The Library tool's agent against a model that says what the test tells
   it to: what it searches, and what is kept of what it chooses. */

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const finish = (reason: "stop" | "tool-calls" | "content-filter") => ({ unified: reason, raw: undefined })

const says = (value: unknown, reason: "stop" | "content-filter" = "stop") => ({
  content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value) }],
  finishReason: finish(reason),
  usage,
  warnings: [],
})
let calls = 0
const searches = (queries: string[]) => ({
  content: [{ type: "tool-call" as const, toolCallId: `call-${++calls}`, toolName: "search_library", input: JSON.stringify({ queries }) }],
  finishReason: finish("tool-calls"),
  usage,
  warnings: [],
})

type Rounds = NonNullable<ConstructorParameters<typeof MockLanguageModelV4>[0]>["doGenerate"]
const model = (doGenerate: Rounds) => new MockLanguageModelV4({ doGenerate })

const find = async (mock: MockLanguageModelV4, question = "What did the Buddha say about anger?") => {
  const events: RunEvent[] = []
  const result = await findPassages(question, (event) => events.push(event), { name: "test:model", model: mock })
  return { result, events }
}

const shelf: Shelf = {
  searches: { anger: [hit("dhp", ["s1"], 3), hit("dhp", ["s2"], 2), hit("snp", ["s3"], 1)] },
  texts: { dhp: english("The Dhammapada"), snp: english("The Sutta Nipata") },
  segments: {
    s1: { lines: ["Hatred is never appeased by hatred."], reference: "1-5" },
    s2: { lines: ["Conquer anger by love."], reference: "17-3" },
    s3: { lines: ["Whoever checks arisen anger, as with medicine snake venom."] },
  },
}

const sent = (mock: MockLanguageModelV4, round: number) => JSON.stringify(mock.doGenerateCalls[round].prompt)

beforeEach(() => {
  process.env.LIBRARY_API_KEY = "library-key"
  resetLibrary()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("finding passages", () => {
  it("searches, and answers with what the model chose, in its order, with why", async () => {
    library(shelf)
    const mock = model([
      searches(["anger"]),
      says({
        chosen: [
          { id: "p2", why: "Says anger is overcome by its opposite." },
          { id: "p1", why: " Hatred does not end hatred. " },
        ],
      }),
    ])
    const { result, events } = await find(mock)

    expect(sent(mock, 0)).toContain("What did the Buddha say about anger?")
    expect(result.passages).toEqual([
      expect.objectContaining({
        key: "p2",
        title: "The Dhammapada",
        reference: "17-3",
        text: "Conquer anger by love.",
        why: "Says anger is overcome by its opposite.",
      }),
      expect.objectContaining({
        key: "p1",
        reference: "1-5",
        textId: "dhp",
        editionId: "edition-of-dhp",
        segmentIds: ["s1"],
        why: "Hatred does not end hatred.",
      }),
    ])
    expect(result.note).toBeNull()
    expect(events.map((event) => event.type)).toEqual(["searching", "matched", "chosen", "found"])
  })

  it("drops a choice the library did not return, and a choice made twice", async () => {
    library(shelf)
    const { result } = await find(
      model([
        searches(["anger"]),
        says({
          chosen: [
            { id: "p9", why: "A sutra from memory." },
            { id: "P3", why: "On checking anger." },
            { id: "p3", why: "Again." },
          ],
        }),
      ]),
    )
    expect(result.passages.map((passage) => [passage.key, passage.why])).toEqual([["p3", "On checking anger."]])
  })

  it(`keeps no more than ${MAX_FOUND}`, async () => {
    const many: Shelf = {
      searches: { anger: Array.from({ length: 10 }, (_, index) => hit(`t${index}`, [`s${index}`])) },
      texts: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`t${index}`, english(`Text ${index}`)])),
    }
    library(many)
    const chosen = Array.from({ length: 10 }, (_, index) => ({ id: `p${index + 1}`, why: "Fits." }))
    const { result } = await find(model([searches(["anger"]), says({ chosen })]))
    expect(result.passages).toHaveLength(MAX_FOUND)
  })

  it("says what to ask instead when nothing answers, and only then", async () => {
    library(shelf)
    const { result } = await find(model([searches(["anger"]), says({ chosen: [], note: "  Try asking about patience instead. " })]))
    expect(result).toEqual({ passages: [], note: "Try asking about patience instead." })

    const { result: chose } = await find(model([searches(["anger"]), says({ chosen: [{ id: "p1", why: "Fits." }], note: "Unneeded." })]))
    expect(chose.note).toBeNull()
  })

  it("ends with a RunError when the model chooses in no form it can be read in, or declines", async () => {
    library(shelf)
    await expect(find(model([says("I would rather not.")]))).rejects.toThrow(RunError)
    await expect(find(model([says({ chosen: [] }, "content-filter")]))).rejects.toThrow(/declined this search/)
  })
})
