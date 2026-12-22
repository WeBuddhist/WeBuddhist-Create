import { MockLanguageModelV4 } from "ai/test"
import { describe, expect, it } from "vitest"

import { sentences, type Word } from "@/lib/clipper/rules"
import { proposeClips } from "@/lib/script/agents/clips"

/* The selector agent against a model that says what the test tells it
   to: what it is shown of a talk, how a long talk is read in sections and
   then ranked, and what is kept of its answers. */

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const said = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage,
  warnings: [],
})

/** A talk of `count` sentences of four words, each taking `secondsEach`. */
function talk(count: number, secondsEach = 6): Word[] {
  const words: Word[] = []
  for (let s = 0; s < count; s++) {
    const from = s * secondsEach * 1000
    const step = (secondsEach * 1000) / 4
    for (const [w, text] of ["Sentence", "number", String(s + 1), "ends."].entries()) {
      words.push({ text, start: from + w * step, end: from + (w + 1) * step - 50 })
    }
  }
  return words
}

const shownTo = (model: MockLanguageModelV4, call: number) => JSON.stringify(model.doGenerateCalls[call].prompt)

describe("proposing clips of a talk", () => {
  it("shows a short talk whole, as numbered sentences, with what the creator asked for", async () => {
    const all = sentences(talk(40))
    const model = new MockLanguageModelV4({
      doGenerate: said({
        clips: [
          { first: 3, last: 9, title: "On patience", reason: "A whole thought." },
          { first: 38, last: 44, title: "Past the end", reason: "Not there." },
          { first: 12, last: 10, title: "Backwards", reason: "No." },
        ],
      }),
    })
    const { picks, usage: spent } = await proposeClips(
      { sentences: all, title: "A talk on patience", note: "The part about anger", longestSeconds: 90 },
      { name: "test:model", model },
    )

    expect(model.doGenerateCalls).toHaveLength(1)
    const shown = shownTo(model, 0)
    expect(shown).toContain("1 [0:00] Sentence number 1 ends.")
    expect(shown).toContain("\\n2 Sentence number 2 ends.")
    expect(shown).toContain("11 [1:00] Sentence number 11 ends.")
    expect(shown).toContain("A talk on patience")
    expect(shown).toContain("The part about anger")
    expect(shown).toContain("between 30 and 90 seconds")
    expect(shown).toContain("Pick up to 10 passages")
    expect(model.doGenerateCalls[0].tools ?? []).toHaveLength(0)

    // Numbers it was never shown are not picks.
    expect(picks).toEqual([{ first: 3, last: 9, title: "On patience", reason: "A whole thought." }])
    expect(spent).toMatchObject({ inputTokens: 100, outputTokens: 40, calls: 1 })
  })

  it("reads a long talk in sections and has every passage picked put in order", async () => {
    // 300 sentences of six seconds: half an hour, read in four sections.
    const all = sentences(talk(300))
    const model = new MockLanguageModelV4({
      doGenerate: async ({ prompt }) => {
        const shown = JSON.stringify(prompt)
        if (shown.includes("# The passages")) return said({ order: [3, 1, 99, 3] })
        const [, first] = /sentences (\d+) to (\d+) of 300/.exec(shown)!
        return said({ clips: [{ first: Number(first) + 2, last: Number(first) + 9, title: `From ${first}`, reason: "Whole." }] })
      },
    })
    const { picks, usage: spent } = await proposeClips(
      { sentences: all, title: null, note: null, longestSeconds: 90 },
      { name: "test:model", model },
    )

    const calls = model.doGenerateCalls.map((call) => JSON.stringify(call.prompt))
    const readings = calls.filter((shown) => shown.includes("# The talk"))
    expect(readings.length).toBeGreaterThanOrEqual(3)
    expect(readings.every((shown) => shown.includes("Pick up to 4 passages"))).toBe(true)
    // Each section is shown only its own sentences.
    expect(readings.find((shown) => shown.includes("sentences 1 to"))).not.toContain("Sentence number 250 ends.")

    const ranking = calls.find((shown) => shown.includes("# The passages"))!
    expect(ranking).toContain("## 1. From 1 [0:12]")
    expect(ranking).toContain("Sentence number 3 ends. Sentence number 4 ends.")

    // The order it gave, without what it repeated or made up.
    expect(picks.map((pick) => pick.title)).toEqual([expect.stringMatching(/^From /), "From 1"])
    expect(picks[0].first).toBeGreaterThan(picks[1].first)
    expect(spent.calls).toBe(readings.length + 1)
  })

  it("keeps passages from all through the talk when they could not be put in order, and goes on without a section that failed", async () => {
    const all = sentences(talk(300))
    const model = new MockLanguageModelV4({
      doGenerate: async ({ prompt }) => {
        const shown = JSON.stringify(prompt)
        if (shown.includes("# The passages")) throw new Error("the ranking did not answer")
        const [, first] = /sentences (\d+) to (\d+) of 300/.exec(shown)!
        if (first === "1") throw new Error("this section did not answer")
        return said({
          clips: [0, 10, 20, 30].map((by) => ({
            first: Number(first) + by,
            last: Number(first) + by + 7,
            title: `From ${Number(first) + by}`,
            reason: "Whole.",
          })),
        })
      },
    })
    const { picks } = await proposeClips(
      { sentences: all, title: null, note: null, longestSeconds: 90, keep: 5 },
      { name: "test:model", model },
    )
    expect(picks).toHaveLength(5)
    const firsts = picks.map((pick) => pick.first)
    expect(firsts).toEqual([...firsts].sort((a, b) => a - b))
    expect(firsts[firsts.length - 1] - firsts[0]).toBeGreaterThan(100)
  })

  it("fails when no part of the talk could be read", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error("no answer")
      },
    })
    await expect(
      proposeClips({ sentences: sentences(talk(300)), title: null, note: null, longestSeconds: 90 }, { name: "test:model", model }),
    ).rejects.toThrow(/no answer/)
    await expect(
      proposeClips({ sentences: sentences(talk(40)), title: null, note: null, longestSeconds: 90 }, { name: "test:model", model }),
    ).rejects.toThrow(/no answer/)
  })
})
