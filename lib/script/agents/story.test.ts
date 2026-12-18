import { MockLanguageModelV4 } from "ai/test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { resetLibrary } from "@/lib/library/client"
import { RunError, type RunEvent } from "@/lib/script/agents/run"
import { writeBrief } from "@/lib/script/agents/story"
import { skillFor } from "@/lib/script/skills"
import { english, hit, library, type Shelf } from "@/tests/fake-library"

/* The story agent against a model that says what the test tells it to:
   what it is asked, what its searches bring, and what is kept of the
   plan it answers with. */

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const finish = (reason: "stop" | "tool-calls" | "content-filter") => ({ unified: reason, raw: undefined })

const brief = {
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
  teaching: "Generosity (dana), the first of the perfections: the Dhammapada on what giving brings. [[p1]]",
}

/** A round in which the model answers with `value` as text. */
const says = (value: unknown, reason: "stop" | "content-filter" = "stop") => ({
  content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value) }],
  finishReason: finish(reason),
  usage,
  warnings: [],
})
let calls = 0
/** A round in which the model searches the library. */
const searches = (queries: string[]) => ({
  content: [{ type: "tool-call" as const, toolCallId: `call-${++calls}`, toolName: "search_library", input: JSON.stringify({ queries }) }],
  finishReason: finish("tool-calls"),
  usage,
  warnings: [],
})

type Rounds = NonNullable<ConstructorParameters<typeof MockLanguageModelV4>[0]>["doGenerate"]
const model = (doGenerate: Rounds) => new MockLanguageModelV4({ doGenerate })

const run = async (mock: MockLanguageModelV4, prompt = "a story about a fox and a promise") => {
  const events: RunEvent[] = []
  const result = await writeBrief({ prompt, durationSeconds: 120 }, (event) => events.push(event), { name: "test:model", model: mock })
  return { result, events }
}

const shelf: Shelf = {
  searches: { giving: [hit("dhp", ["s1"], 3)] },
  texts: { dhp: english("The Dhammapada") },
  segments: { s1: { lines: ["The gift of the teaching surpasses all gifts."], reference: "24-21" } },
}

/** What the model was sent in its `round`th round (from 0), as text. */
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

describe("planning a story", () => {
  it("is asked for the idea and the length, searches when the model asks, and answers with the plan and what it read", async () => {
    library(shelf)
    const mock = model([searches(["giving"]), says(brief)])
    const { result, events } = await run(mock)

    expect(sent(mock, 0)).toContain("a story about a fox and a promise")
    expect(sent(mock, 0)).toContain("will run 2 min")
    // The passage came back to the model under its key, and is kept for the writer under the same key.
    expect(sent(mock, 1)).toContain('"id":"p1"')
    expect(sent(mock, 1)).toContain("The gift of the teaching surpasses all gifts.")
    expect(result.brief).toEqual(brief)
    expect(result.passages).toEqual([
      expect.objectContaining({
        key: "p1",
        title: "The Dhammapada",
        reference: "24-21",
        text: "The gift of the teaching surpasses all gifts.",
      }),
    ])
    expect(result.model).toBe("test:model")
    expect(result.usage).toMatchObject({ inputTokens: 200, outputTokens: 80, searches: 1, passagesFound: 1 })
    expect(events.map((event) => event.type)).toEqual(["searching", "matched", "chosen", "found"])
  })

  it("starts from a passage the creator chose, which is p1 and is kept, and a search after it is p2", async () => {
    library({ ...shelf, searches: { giving: [hit("dhp", ["s9"], 3)] }, segments: { s9: { lines: ["Give, even from a little."] } } })
    const mock = model([searches(["giving"]), says(brief)])
    const chosen = {
      key: "p1",
      title: "The Sutra of Generosity",
      reference: "3",
      text: "A gift given gladly returns as joy.",
      textId: "gen",
      editionId: "ed-gen",
      segmentIds: ["g1"],
    }
    const result = await writeBrief({ prompt: "a fox and a gift", durationSeconds: 120, passage: chosen }, () => {}, {
      name: "test:model",
      model: mock,
    })
    expect(sent(mock, 0)).toContain("chose this passage")
    expect(sent(mock, 0)).toContain("[p1] The Sutra of Generosity, 3")
    expect(sent(mock, 0)).toContain("A gift given gladly returns as joy.")
    expect(sent(mock, 1)).toContain('"id":"p2"')
    expect(result.passages.map((passage) => [passage.key, passage.title])).toEqual([
      ["p1", "The Sutra of Generosity"],
      ["p2", "The Dhammapada"],
    ])
  })

  it("plans without the library when there is none, and says so to the model", async () => {
    delete process.env.LIBRARY_API_KEY
    const mock = model([says(brief)])
    const { result, events } = await run(mock)
    expect(sent(mock, 0)).toContain("cannot be searched today")
    expect(mock.doGenerateCalls[0].tools ?? []).toEqual([])
    expect(result.brief).toEqual(brief)
    expect(result.passages).toEqual([])
    expect(events).toEqual([])
  })

  it("has nothing to keep when the model answers with no plan, or with a plan that is not whole", async () => {
    delete process.env.LIBRARY_API_KEY
    await expect(run(model([says("I would rather not.")]))).rejects.toThrow(RunError)
    await expect(run(model([says("I would rather not.")]))).rejects.toThrow(/without planning the story/)
    await expect(run(model([says({ ...brief, beats: undefined })]))).rejects.toThrow(/without planning the story/)
    await expect(run(model([says({ ...brief, meaning: "" })]))).rejects.toThrow(/without planning the story/)
  })

  it("says when the AI service declined the idea", async () => {
    delete process.env.LIBRARY_API_KEY
    await expect(run(model([says(brief, "content-filter")]))).rejects.toThrow(/declined to plan/)
  })
})

describe("planning from a skill", () => {
  const verse = skillFor("verse-explainer")!
  const planned = {
    meaning: "Anger burns the one who holds it first.",
    character: "A woman on her commute, jaw tight after a meeting.",
    setting: "A crowded train at dusk.",
    beats: {
      verse: "The Dhammapada's verse on anger, read in full. [[p1]]",
      plainWords: "Holding anger hurts you before it hurts anyone else.",
      example: "She replays the meeting and her shoulders rise.",
      return: "The key line again, as she lets her shoulders drop.",
    },
    teaching: "The Dhammapada, chapter on anger. [[p1]]",
  }

  it("is told the skill's format and beats, answers in them, and the plan names the skill", async () => {
    delete process.env.LIBRARY_API_KEY
    const mock = model([says(planned)])
    const result = await writeBrief({ prompt: "anger at work", durationSeconds: 60, skill: verse }, () => {}, {
      name: "test:model",
      model: mock,
    })
    const told = JSON.stringify(mock.doGenerateCalls[0].prompt)
    expect(told).toContain("verse explainer")
    expect(told).toContain("Plain words")
    expect(told).not.toContain("a story of ours")
    expect(result.brief).toEqual({ ...planned, skill: "verse-explainer" })
  })

  it("has nothing to keep when the model answers in another format's beats", async () => {
    delete process.env.LIBRARY_API_KEY
    await expect(
      writeBrief({ prompt: "anger at work", durationSeconds: 60, skill: verse }, () => {}, {
        name: "test:model",
        model: model([says(brief)]),
      }),
    ).rejects.toThrow(/without planning the story/)
  })

  it("plans the studio's own story, naming no skill, when none is chosen", async () => {
    delete process.env.LIBRARY_API_KEY
    const mock = model([says(brief)])
    const { result } = await run(mock)
    expect(JSON.stringify(mock.doGenerateCalls[0].prompt)).toContain("a story of ours")
    expect(result.brief).not.toHaveProperty("skill")
  })
})
