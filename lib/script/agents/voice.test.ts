import { MockSpeechModelV4 } from "ai/test"
import { describe, expect, it } from "vitest"

import { RunError } from "@/lib/script/agents/run"
import { speakScene } from "@/lib/script/agents/voice"
import { wav } from "@/tests/wav"

/* The voice agent against a speech model that answers what the test
   tells it to: what it is asked for, and what is kept of the answer. */

/** A model that answers `audio`, and remembers what it was asked. */
const reads = (audio: Uint8Array) => {
  const calls: Parameters<MockSpeechModelV4["doGenerate"]>[0][] = []
  const model = new MockSpeechModelV4({
    doGenerate: async (options) => {
      calls.push(options)
      return { audio, warnings: [], response: { timestamp: new Date(), modelId: "test", headers: {} } }
    },
  })
  return { model, calls }
}

describe("reading a scene aloud", () => {
  it("asks for the words in the chosen voice and language, with no instruction that could bend the voice, as a WAV, and keeps the sound with its length", async () => {
    const { model, calls } = reads(wav(2_500))
    const spoken = await speakScene(
      { text: "The fox came to the henhouse as the light went.", language: "en", voice: "Puck" },
      { name: "test:voice", model },
    )
    expect(spoken).toMatchObject({ mime: "audio/wav", durationMs: 2_500, voice: "Puck", model: "test:voice" })
    expect(spoken.bytes.byteLength).toBe(wav(2_500).byteLength)
    expect(calls[0]).toMatchObject({
      text: "The fox came to the henhouse as the light went.",
      voice: "Puck",
      language: "en",
      outputFormat: "wav",
    })
    expect(calls[0].instructions).toBeUndefined()
    expect(calls[0].abortSignal).toBeDefined()
  })

  it("leaves the language to the model when the script has none", async () => {
    const { model, calls } = reads(wav(100))
    await speakScene({ text: "Words.", language: null, voice: "Kore" }, { name: "test:voice", model })
    expect(calls[0].language).toBeUndefined()
  })

  it("says so, for the creator, when the model answers without sound, or with sound the studio cannot keep", async () => {
    const silent = reads(new Uint8Array()).model
    await expect(speakScene({ text: "Words.", language: "en", voice: "Kore" }, { name: "test:voice", model: silent })).rejects.toThrow(
      RunError,
    )
    await expect(speakScene({ text: "Words.", language: "en", voice: "Kore" }, { name: "test:voice", model: silent })).rejects.toThrow(
      /answered without sound/,
    )
    // Bytes of no known kind are taken for MP3 by the SDK, under a name the studio does not store.
    const odd = reads(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])).model
    await expect(speakScene({ text: "Words.", language: "en", voice: "Kore" }, { name: "test:voice", model: odd })).rejects.toThrow(
      /a form the studio cannot keep/,
    )
  })
})
