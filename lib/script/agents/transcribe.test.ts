import { afterEach, describe, expect, it, vi } from "vitest"

import { RunError } from "@/lib/script/agents/run"
import { transcribe, TranscriberBusy, wordsOf } from "@/lib/script/agents/transcribe"
import { json, stubFetch } from "@/tests/http"

/* The transcriber against a service that answers what the test tells it
   to: what is sent (the sound whole, as a stream), and what is made of
   the answer. The answers are in the shape the real service gave on
   22 December 2026 (docs/clipper-research.md). */

const using = { name: "google:test-transcribe", id: "test-transcribe", apiKey: "key" }

const heard = (text: string, from: number, to: number, at: [number, number], language = "en") => ({
  type: "word_info",
  text,
  start_offset: `${from}s`,
  end_offset: `${to}s`,
  language_code: language,
  start_index: at[0],
  end_index: at[1],
})

const answer = (annotations: unknown[]) => ({
  status: "completed",
  usage: { total_tokens: 482, total_input_tokens: 427, total_output_tokens: 55 },
  steps: [{ type: "model_output", content: [{ type: "text", text: "…", annotations }] }],
})

/** A sound that arrives in pieces of awkward sizes. */
function sound(bytes: Uint8Array, pieces: number[]) {
  return {
    mime: "audio/webm",
    stream: async () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          let at = 0
          for (const size of pieces) {
            controller.enqueue(bytes.subarray(at, at + size))
            at += size
          }
          if (at < bytes.length) controller.enqueue(bytes.subarray(at))
          controller.close()
        },
      }),
  }
}

afterEach(() => vi.unstubAllGlobals())

describe("writing down a talk", () => {
  it("sends the sound whole, however it arrives, and asks for every word's time", async () => {
    const bytes = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 256)
    const seen = stubFetch([
      ["POST https://generativelanguage.googleapis.com/v1beta/interactions", json(answer([heard("Patience", 0.36, 0.76, [0, 8])]))],
    ])

    await transcribe(sound(bytes, [1, 2, 4, 100, 331]), using)

    expect(seen).toHaveLength(1)
    expect(seen[0].headers.get("x-goog-api-key")).toBe("key")
    const sent = JSON.parse(new TextDecoder().decode(seen[0].body as Uint8Array))
    expect(sent.model).toBe("test-transcribe")
    expect(sent.input[0].mime_type).toBe("audio/webm")
    expect(Buffer.from(sent.input[0].data, "base64").equals(Buffer.from(bytes))).toBe(true)
    expect(sent.generation_config.transcription_config.mode).toEqual({ type: "verbatim", timestamp_granularities: ["word"] })
  })

  it("keeps each word with its times in milliseconds, the language most were heard in, and what it cost", async () => {
    stubFetch([
      [
        "POST",
        json(
          answer([heard("Patience", 0.36, 0.76, [0, 8]), heard("is", 0.76, 0.92, [9, 11]), heard("བཟོད་པ།", 1.2, 1.9, [12, 19], "bo-CN")]),
        ),
      ],
    ])
    const transcript = await transcribe(sound(new Uint8Array(10), []), using)
    expect(transcript.words).toEqual([
      { text: "Patience", start: 360, end: 760, language: "en" },
      { text: "is", start: 760, end: 920, language: "en" },
      { text: "བཟོད་པ།", start: 1200, end: 1900, language: "bo" },
    ])
    expect(transcript.language).toBe("en")
    expect(transcript.usage).toEqual({ inputTokens: 427, outputTokens: 55, totalTokens: 482 })
  })

  it("marks words written with nothing between them, and leaves out a word with no time", () => {
    const words = wordsOf(
      answer([
        heard("བཀྲ་ཤིས་", 0, 0.5, [0, 8], "bo"),
        heard("བདེ་ལེགས།", 0.5, 1.1, [8, 17], "bo"),
        { type: "word_info", text: "lost", language_code: "en" },
        heard("Thank", 1.5, 1.8, [18, 23]),
        { type: "url_citation", text: "not a word" },
      ]),
    )
    expect(words.map((word) => [word.text, word.joined ?? false])).toEqual([
      ["བཀྲ་ཤིས་", true],
      ["བདེ་ལེགས།", false],
      ["Thank", false],
    ])
  })

  it("says so when no speech is heard or the sound is refused, and asks to be tried again when the service is busy", async () => {
    stubFetch([["POST", json(answer([]))]])
    await expect(transcribe(sound(new Uint8Array(3), []), using)).rejects.toThrow(/No speech was heard/)

    stubFetch([["POST", json({ error: { message: "Unsupported audio" } }, { status: 400 })]])
    await expect(transcribe(sound(new Uint8Array(3), []), using)).rejects.toBeInstanceOf(RunError)

    stubFetch([["POST", json({ error: { message: "Resource exhausted" } }, { status: 429 })]])
    await expect(transcribe(sound(new Uint8Array(3), []), using)).rejects.toBeInstanceOf(TranscriberBusy)

    stubFetch([
      [
        "POST",
        () => {
          throw new TypeError("fetch failed")
        },
      ],
    ])
    await expect(transcribe(sound(new Uint8Array(3), []), using)).rejects.toBeInstanceOf(TranscriberBusy)
  })
})
