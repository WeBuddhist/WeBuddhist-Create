import { MockLanguageModelV4 } from "ai/test"
import { describe, expect, it } from "vitest"

import { reviewScript } from "@/lib/script/agents/review"

/* The reviewer against a model that says what the test tells it to: what
   it is shown, which is the script alone, and what is kept of its answer. */

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const says = (value: unknown) =>
  new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value) }],
      finishReason: { unified: "stop" as const, raw: undefined },
      usage,
      warnings: [],
    },
  })

const review = {
  understood: "  A fox promises a hen to wait, and is fed in the end by waiting.  ",
  verdict: "pass",
  notes: [
    { scene: 2, problem: "The other foxes appear with no introduction.", fix: "Give them a line in the first scene.", sure: true },
    { scene: null, problem: "The lesson is said twice.", fix: "Say it once, at the end.", sure: false },
  ],
}

describe("reading a script with fresh eyes", () => {
  it("is shown the script and its title, without the marks of the page, and keeps what it said", async () => {
    const model = says(review)
    const read = await reviewScript(
      { title: "The fox who waited", body: "[Visual: a henhouse at night]\nThe hen asked the fox to wait. [[p1]]\n\nIt waited." },
      { name: "test:model", model },
    )

    const shown = JSON.stringify(model.doGenerateCalls[0].prompt)
    expect(shown).toContain("# The fox who waited")
    expect(shown).toContain("[Visual: a henhouse at night]")
    expect(shown).toContain("The hen asked the fox to wait.")
    expect(shown).not.toContain("[[p1]]")
    // The instructions give it nothing but the script: no request, no plan.
    expect(model.doGenerateCalls[0].tools ?? []).toEqual([])
    expect(read).toEqual({ ...review, understood: review.understood.trim() })
  })

  it("fails where the model gives no review, for the caller to decide what that costs", async () => {
    await expect(
      reviewScript({ title: "A title", body: "Words." }, { name: "test:model", model: says("I would rather not.") }),
    ).rejects.toThrow()
    await expect(
      reviewScript({ title: "A title", body: "Words." }, { name: "test:model", model: says({ ...review, verdict: "maybe" }) }),
    ).rejects.toThrow()
  })
})
