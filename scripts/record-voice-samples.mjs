// Records the sample of each voice that the Voice tab plays before a voice
// is chosen: one short sentence, the same for all, as public/voices/<key>.mp3.
//
//   node --env-file-if-exists=.env.local scripts/record-voice-samples.mjs
//
// The files are committed, so listening to a sample calls no model and costs
// nothing. Run this only when VOICES in lib/script/rules.ts gains a voice, or
// when SPEECH_MODEL changes how they sound. A voice that has a file is
// skipped: delete the file to record it again. Needs ffmpeg.
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync } from "node:fs"
import { createGoogle } from "@ai-sdk/google"
import { generateSpeech } from "ai"

const SAMPLE = "Once, under an old tree, a fox made a promise."
// As READING in lib/script/agents/voice.ts, so a sample sounds as a clip will.
const READING = "Read this aloud as a storyteller reading to children: unhurried, warm and clear, with a short pause at each full stop"

const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY
if (!apiKey) {
  console.error("GOOGLE_GENERATIVE_AI_API_KEY is not set")
  process.exit(1)
}
const id = (process.env.SPEECH_MODEL?.trim() || "google:gemini-2.5-flash-preview-tts").replace(/^google:/, "")
const model = createGoogle({ apiKey }).speech(id)

const rules = readFileSync(new URL("../lib/script/rules.ts", import.meta.url), "utf8")
const list = rules.match(/export const VOICES = \[([\s\S]*?)\] as const/)?.[1] ?? ""
const voices = [...list.matchAll(/key: "(\w+)"/g)].map((match) => match[1])
if (voices.length === 0) {
  console.error("No voices found in lib/script/rules.ts")
  process.exit(1)
}

const folder = new URL("../public/voices/", import.meta.url)
mkdirSync(folder, { recursive: true })
for (const voice of voices) {
  const file = new URL(`${voice}.mp3`, folder)
  if (existsSync(file)) {
    console.log(`${voice}: already recorded`)
    continue
  }
  const { audio } = await generateSpeech({ model, text: SAMPLE, voice, outputFormat: "wav", instructions: READING, language: "en" })
  execFileSync("ffmpeg", ["-v", "error", "-i", "pipe:0", "-ac", "1", "-b:a", "64k", file.pathname], { input: audio.uint8Array })
  console.log(`${voice}: recorded`)
}
