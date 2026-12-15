import { MockLanguageModelV4 } from "ai/test"
import { describe, expect, it } from "vitest"

import { castStory } from "@/lib/script/agents/cast"
import type { Brief } from "@/lib/script/rules"

/* The cast agent against a model that says what the test tells it to:
   what it is shown (the plan and the script, without the marks of the
   page) and what is kept of its answer. */

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const says = (value: unknown) =>
  new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: "text" as const, text: JSON.stringify(value) }],
      finishReason: { unified: "stop" as const, raw: undefined },
      usage,
      warnings: [],
    },
  })

const brief: Brief = {
  meaning: "A fox learns that a kept promise is worth more than a quick meal.",
  character: "A young fox who wants to be trusted by the farm animals.",
  setting: "A farm at the edge of a forest, late summer.",
  beats: {
    hook: "The fox slips into the henhouse at night.",
    conflict: "The fox is hungry.",
    journey: "It waits one night, then two.",
    turningPoint: "The hen leads it to the fallen apples.",
    transformation: "The fox shares the apples.",
    lesson: "What is given freely feeds more than what is taken.",
  },
  teaching: "Generosity (dana).",
}

const proposal = {
  style: "Gouache on rough paper, soft edges, warm evening light.",
  palette: "Ochre for the fields, rust for the fox, deep indigo for the night.",
  cast: [
    {
      name: "The fox",
      role: "character",
      description: "A young fox, thin, rust-red, with a white chest.",
      features: "A notch in the left ear.",
    },
    { name: "The henhouse", role: "place", description: "A low wooden hut with a sloping roof.", features: "Three steps to its door." },
  ],
}

describe("proposing the look and the cast", () => {
  it("is shown the plan and the script without the marks of the page, and keeps what it proposed", async () => {
    const model = says(proposal)
    const cast = await castStory(
      { brief, title: "The fox who waited", body: "[Visual: a henhouse at night]\nThe hen asked the fox to wait. [[p1]]\n\nIt waited." },
      { name: "test:model", model },
    )
    expect(cast).toEqual(proposal)

    const shown = JSON.stringify(model.doGenerateCalls[0].prompt)
    expect(shown).toContain("The fox who waited")
    expect(shown).toContain("A young fox who wants to be trusted")
    expect(shown).toContain("The hen asked the fox to wait.")
    expect(shown).not.toContain("[[p1]]")
    expect(shown).toContain("design sheet")
    expect(model.doGenerateCalls[0].tools ?? []).toHaveLength(0)
  })

  it("refuses an answer that is not a cast", async () => {
    await expect(
      castStory({ brief, title: "T", body: "Words." }, { name: "test:model", model: says({ style: "x", cast: "none" }) }),
    ).rejects.toThrow()
  })
})
