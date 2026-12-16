import { MockImageModelV4 } from "ai/test"
import { describe, expect, it } from "vitest"

import { drawFrame, drawSheet, framePrompt, sheetPrompt } from "@/lib/script/agents/draw"
import { RunError } from "@/lib/script/agents/run"
import type { Look } from "@/lib/script/rules"

/* The draw agent against a picture model that answers what the test
   tells it to: what it is asked for, and what is kept of the answer. */

const look: Look = { style: "Gouache on rough paper, soft edges.", palette: "Ochre, rust, indigo.", format: "9:16" }
const fox = {
  name: "The fox",
  role: "character" as const,
  description: "A young fox, rust-red, with a white chest.",
  features: "A notch in the left ear.",
}

const png = () => {
  const bytes = new Uint8Array(64)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return bytes
}
/** A model that answers `images`, and remembers what it was asked. */
const draws = (images: Uint8Array[]) => {
  const calls: Parameters<MockImageModelV4["doGenerate"]>[0][] = []
  const model = new MockImageModelV4({
    doGenerate: async (options) => {
      calls.push(options)
      // An empty answer is retried by the SDK unless the model says retrying will not help.
      return { images, isRetryable: false, warnings: [], response: { timestamp: new Date(), modelId: "test", headers: {} } }
    },
  })
  return { model, calls }
}

describe("the prompt of a design sheet", () => {
  it("puts the style and the palette first, then the subject as written, and asks for an empty ground", () => {
    const prompt = sheetPrompt(look, fox)
    expect(prompt.indexOf("Gouache")).toBeLessThan(prompt.indexOf("A young fox"))
    expect(prompt).toContain("Palette: Ochre, rust, indigo.")
    expect(prompt).toContain("The character, The fox: A young fox")
    expect(prompt).toContain("The same in every view: A notch in the left ear.")
    expect(prompt).toContain("nothing written")
    expect(prompt).toContain("standing from the front, standing from the side")
  })

  it("asks for views of a place or an object as suit it", () => {
    expect(sheetPrompt(look, { ...fox, role: "place", name: "The henhouse" })).toContain("one place")
    expect(sheetPrompt(look, { ...fox, role: "prop", name: "The bowl", features: "" })).toContain("one object")
    expect(sheetPrompt(look, { ...fox, features: "" })).not.toContain("The same in every view")
  })
})

describe("drawing a sheet", () => {
  it("asks the model for one picture in the story's shape, and keeps its bytes, its kind and the prompt", async () => {
    const { model, calls } = draws([png()])
    const drawn = await drawSheet(look, fox, { name: "test:picture", model })
    expect(drawn.mime).toBe("image/png")
    expect(drawn.bytes).toHaveLength(64)
    expect(drawn.model).toBe("test:picture")
    expect(drawn.prompt).toContain("A young fox")
    expect(calls[0]).toMatchObject({ aspectRatio: "9:16", n: 1 })
    expect(JSON.stringify(calls[0].prompt)).toContain("Gouache")
  })

  it("says so, for the creator, when the model answers without a picture", async () => {
    await expect(drawSheet(look, fox, { name: "test:picture", model: draws([]).model })).rejects.toThrow(RunError)
    await expect(drawSheet(look, fox, { name: "test:picture", model: draws([]).model })).rejects.toThrow(/answered without a picture/)
  })
})

describe("the prompt of a frame", () => {
  it("puts the look first, then the scene's words, then which sheet is whose", () => {
    const prompt = framePrompt(look, "The fox sits left of frame, looking at the henhouse.", [
      { name: "The fox", bytes: png() },
      { name: "The henhouse", bytes: png() },
    ])
    expect(prompt.indexOf("Gouache")).toBeLessThan(prompt.indexOf("The fox sits"))
    expect(prompt).toContain("picture 1 is The fox; picture 2 is The henhouse")
    expect(prompt).toContain("Nothing written")
  })

  it("says nothing of sheets when there are none", () => {
    expect(framePrompt(look, "An empty courtyard.", [])).not.toContain("design sheets")
  })
})

describe("drawing a frame", () => {
  it("shows the model the sheets beside the prompt, in the story's shape", async () => {
    const { model, calls } = draws([png()])
    const fox = png()
    const drawn = await drawFrame(look, "The fox waits.", [{ name: "The fox", bytes: fox }], { name: "test:picture", model })
    expect(drawn.mime).toBe("image/png")
    expect(drawn.prompt).toContain("The fox waits.")
    expect(calls[0]).toMatchObject({ aspectRatio: "9:16", n: 1, prompt: expect.stringContaining("picture 1 is The fox") })
    // The sheets go to the model as files beside the words, each with its kind read from its bytes.
    expect(calls[0].files).toEqual([{ type: "file", mediaType: "image/png", data: fox }])
  })

  it("sends words alone when there are no sheets", async () => {
    const { model, calls } = draws([png()])
    await drawFrame(look, "An empty courtyard.", [], { name: "test:picture", model })
    expect(calls[0].files).toBeUndefined()
  })
})
