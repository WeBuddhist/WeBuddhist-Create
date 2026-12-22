import "server-only"

import type { Word } from "@/lib/clipper/rules"
import { transcriber, type Transcriber } from "@/lib/script/model"
import { counted, RunError } from "@/lib/script/agents/run"

/* The transcriber: it hears a talk and writes down every word with when
   it starts and ends. It is the only agent with nothing to decide, and
   the only one asked directly instead of through the AI SDK.

   Directly, because of memory. An hour of talk is about 14 MB of sound
   (lib/clipper/rules.ts, SOUND_BITRATE) and can be 60; the SDK holds the
   sound as one string and copies it several times over on the way out,
   which measured 313 MB for 58 MB of sound, on a server that has 512 in
   all. Here the request is a stream: the sound comes out of the bucket a
   piece at a time and each piece is sent on as it is turned to text, so
   the server holds a few hundred kilobytes of it whatever its length
   (docs/clipper-research.md, "What was measured").

   Whatever service is asked, the answer leaves here in one shape: the
   words of lib/clipper/rules.ts, in milliseconds. */

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"

/** Longer than the longest talk took in the trial several times over, shorter than a step's lease. */
const LISTEN_LIMIT_MS = 12 * 60_000

export type Sound = {
  mime: string
  /** The sound, from its first byte. Called once. */
  stream: () => Promise<ReadableStream<Uint8Array>>
}

export type Transcript = {
  words: Word[]
  /** The language most of it was heard in ("en", "bo"), where the transcriber said. */
  language: string | null
  usage: Record<string, number>
}

/** A JSON request whose `data` is the sound in base64, made a piece at a time: no piece of it is held twice. */
function requestBody(sound: Sound, model: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  const opening = `{"model":${JSON.stringify(model)},"input":[{"type":"audio","mime_type":${JSON.stringify(sound.mime)},"data":"`
  const closing = `"}],"generation_config":{"transcription_config":{"mode":{"type":"verbatim","timestamp_granularities":["word"]}}}}`
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  // Base64 turns three bytes into four letters, so only whole threes are sent on; the rest waits for the next piece.
  let carry: Buffer = Buffer.alloc(0)
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      reader = (await sound.stream()).getReader()
      controller.enqueue(encoder.encode(opening))
    },
    async pull(controller) {
      for (;;) {
        const { value, done } = await reader!.read()
        if (done) {
          controller.enqueue(encoder.encode(carry.toString("base64") + closing))
          controller.close()
          return
        }
        const all = carry.length ? Buffer.concat([carry, value]) : Buffer.from(value.buffer, value.byteOffset, value.byteLength)
        const whole = all.length - (all.length % 3)
        // Copied, because the piece it is a view of is given back to the stream.
        carry = Buffer.from(all.subarray(whole))
        if (whole) {
          controller.enqueue(encoder.encode(all.subarray(0, whole).toString("base64")))
          return
        }
      }
    },
    async cancel(reason) {
      await reader?.cancel(reason)
    },
  })
}

type Heard = {
  type?: string
  text?: string
  start_offset?: string
  end_offset?: string
  language_code?: string
  speaker_label?: string
  start_index?: number
  end_index?: number
}

/** "12.360s" as milliseconds. */
function milliseconds(offset: string | undefined): number | null {
  const seconds = Number.parseFloat(offset ?? "")
  return Number.isFinite(seconds) ? Math.round(seconds * 1000) : null
}

/* The words of an answer, in the order they were said. A word with no
   time is left out: a clip cannot be cut on it. Two words with nothing
   between them in the text (Tibetan, Chinese) are marked `joined`, so
   they are put back together without a space. */
export function wordsOf(answer: unknown): Word[] {
  const steps = (answer as { steps?: { content?: { annotations?: Heard[] }[] }[] })?.steps ?? []
  const heard = steps
    .flatMap((step) => step.content ?? [])
    .flatMap((content) => content.annotations ?? [])
    .filter((word) => word.type === "word_info")
  const words: Word[] = []
  let before: Heard | undefined
  for (const word of heard) {
    const text = word.text?.trim()
    const start = milliseconds(word.start_offset)
    const end = milliseconds(word.end_offset)
    if (!text || start === null || end === null) continue
    const previous = words[words.length - 1]
    if (previous && before && Number.isInteger(before.end_index) && before.end_index === word.start_index) previous.joined = true
    words.push({
      text,
      start,
      // A word that ends before it starts, or starts before the last one did, is the transcriber's slip: keep the order.
      end: Math.max(end, start),
      ...(word.language_code ? { language: word.language_code.toLowerCase().split("-")[0] } : {}),
      ...(word.speaker_label ? { speaker: word.speaker_label } : {}),
    })
    before = word
  }
  return words.sort((a, b) => a.start - b.start)
}

/** The language most of the words were heard in. */
function mostHeard(words: Word[]): string | null {
  const counts = new Map<string, number>()
  for (const word of words) if (word.language) counts.set(word.language, (counts.get(word.language) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** Whether trying again could help: the service was busy or unreachable, as against refusing the sound. */
export class TranscriberBusy extends Error {
  constructor(message: string) {
    super(message)
    this.name = "TranscriberBusy"
  }
}

/* Writes down what is said in `sound`. Throws RunError when the service
   refuses the sound or hears no words in it, and TranscriberBusy when it
   did not answer and another try may. */
export async function transcribe(sound: Sound, using: Transcriber = transcriber()): Promise<Transcript> {
  let response: Response
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": using.apiKey },
      body: requestBody(sound, using.id),
      // A body that is a stream is sent as it is made.
      duplex: "half",
      signal: AbortSignal.timeout(LISTEN_LIMIT_MS),
    } as RequestInit & { duplex: "half" })
  } catch (error) {
    console.error("clipper: the transcriber could not be reached", error)
    throw new TranscriberBusy("The service that writes down the talk did not answer.")
  }
  if (!response.ok) {
    // What it said goes to the log, without the key and without the sound.
    console.error(`clipper: the transcriber answered ${response.status}`, (await response.text().catch(() => "")).slice(0, 500))
    if (response.status === 429 || response.status >= 500) throw new TranscriberBusy("The service that writes down the talk is busy.")
    if (response.status === 401 || response.status === 403)
      throw new RunError("The service that writes down the talk refused the studio's key. This needs fixing on our side.")
    throw new RunError("The sound of this video could not be read. Try the video again, or another copy of it.")
  }
  const answer = (await response.json()) as { usage?: { total_input_tokens?: number; total_output_tokens?: number; total_tokens?: number } }
  const words = wordsOf(answer)
  if (words.length === 0) throw new RunError("No speech was heard in this video.")
  return {
    words,
    language: mostHeard(words),
    usage: counted({
      inputTokens: answer.usage?.total_input_tokens,
      outputTokens: answer.usage?.total_output_tokens,
      totalTokens: answer.usage?.total_tokens,
    }),
  }
}
