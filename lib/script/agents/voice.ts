import "server-only"
import { generateSpeech, NoSpeechGeneratedError } from "ai"

import { AUDIO_MIMES } from "@/lib/media-rules"
import { audioDurationMs } from "@/lib/media-sniff"
import { RunError } from "@/lib/script/agents/run"
import { speechModel, type VoiceModel } from "@/lib/script/model"
import type { Voice } from "@/lib/script/rules"

/* The voice agent: the one that reads aloud. It is given the words of one
   scene, the script's language and the voice the creator chose, and
   answers with one sound clip and how long it plays. It reads as a
   storyteller would to children. Each call is one clip; the caller stores
   it (lib/voice.ts) and counts it against the creator's day
   (lib/script/rules.ts, MAX_CLIPS_PER_DAY). */

export type Spoken = {
  bytes: Uint8Array
  mime: string
  /** How long it plays, read from the file. Null when the file does not say. */
  durationMs: number | null
  voice: Voice
  model: string
}

/** Shorter than the clip's timeout (DRAW_TIMEOUT_MS in lib/script/rules.ts), so a reading that is stopped says so itself. */
export const SPEAK_LIMIT_MS = 3 * 60_000

/** How to read: said to the model before the words. */
export const READING =
  "Read this aloud as a storyteller reading to children: unhurried, warm and clear, with a short pause at each full stop"

/** Reads one scene aloud. Throws RunError when the model gives no sound. */
export async function speakScene(
  input: { text: string; language: string | null; voice: Voice },
  using: VoiceModel = speechModel(),
): Promise<Spoken> {
  try {
    const { audio } = await generateSpeech({
      model: using.model,
      text: input.text,
      voice: input.voice,
      outputFormat: "wav",
      instructions: READING,
      language: input.language ?? undefined,
      abortSignal: AbortSignal.timeout(SPEAK_LIMIT_MS),
    })
    const mime = audio.mediaType
    if (!(AUDIO_MIMES as readonly string[]).includes(mime)) {
      throw new RunError("The voice model answered with sound in a form the studio cannot keep. Try again.")
    }
    return { bytes: audio.uint8Array, mime, durationMs: audioDurationMs(audio.uint8Array, mime), voice: input.voice, model: using.name }
  } catch (error) {
    if (NoSpeechGeneratedError.isInstance(error)) {
      throw new RunError("The voice model answered without sound. Try again.")
    }
    throw error
  }
}
