import { MockLanguageModelV4 } from "ai/test"
import { describe, expect, it } from "vitest"

import { writeFramePrompt } from "@/lib/script/agents/frames"
import type { Look } from "@/lib/script/rules"

/* The frames agent against a model that says what the test tells it to:
   what it is shown of the scene, the look and the cast, and what is kept
   of its answer. */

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

const look: Look = { style: "Gouache on rough paper.", palette: "Ochre, rust, indigo.", format: "16:9" }
const fox = { name: "The fox", role: "character" as const, description: "A young fox, rust-red.", features: "A notch in the left ear." }

describe("writing a frame's prompt", () => {
  it("is shown the scene without the marks of the page, the look and the cast in it, and keeps the paragraph", async () => {
    const model = says({ prompt: "Wide shot: the fox, left of frame, at the door of the henhouse at dusk." })
    const prompt = await writeFramePrompt(
      {
        scene: {
          index: 3,
          visual: "the fox at the door of the henhouse",
          narration: "The hen asked the fox to wait. [[p1]]",
          text: "Wait",
        },
        look,
        cast: [fox],
      },
      { name: "test:model", model },
    )
    expect(prompt).toBe("Wide shot: the fox, left of frame, at the door of the henhouse at dusk.")

    const shown = JSON.stringify(model.doGenerateCalls[0].prompt)
    expect(shown).toContain("Scene 3")
    expect(shown).toContain("the fox at the door of the henhouse")
    expect(shown).toContain("The hen asked the fox to wait.")
    expect(shown).not.toContain("[[p1]]")
    expect(shown).toContain("do not draw it): Wait")
    expect(shown).toContain("Gouache")
    expect(shown).toContain("The fox (character): A young fox, rust-red. The same in every picture: A notch")
    expect(model.doGenerateCalls[0].tools ?? []).toHaveLength(0)
  })

  it("says when nobody from the cast is in the scene, and when the writer gave no direction", async () => {
    const model = says({ prompt: "An empty courtyard." })
    await writeFramePrompt(
      { scene: { index: 1, visual: null, narration: "Silence.", text: null }, look, cast: [] },
      { name: "test:model", model },
    )
    const shown = JSON.stringify(model.doGenerateCalls[0].prompt)
    expect(shown).toContain("Nobody from the cast is in this scene.")
    expect(shown).toContain("the writer gave no direction")
  })

  it("refuses an answer that is not a prompt", async () => {
    await expect(
      writeFramePrompt(
        { scene: { index: 1, visual: null, narration: "x", text: null }, look, cast: [] },
        { name: "test:model", model: says({ prompt: "" }) },
      ),
    ).rejects.toThrow()
  })
})
