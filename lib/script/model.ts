import "server-only"
import { createGoogle } from "@ai-sdk/google"
import { createOpenRouter } from "@openrouter/ai-sdk-provider"
import type { ImageModel, LanguageModel, SpeechModel } from "ai"

/* Which model writes scripts, which draws, and which reads aloud.

   The studio holds two keys. OPENROUTER_API_KEY is the one point of
   access for writing and drawing: OpenRouter fronts every provider's
   models behind one key, and the studio picks a cheap one from Google.
   GOOGLE_GENERATIVE_AI_API_KEY reads the voice-over, because OpenRouter
   carries no speech model from Google (see docs/operations.md). The same
   key hears a talk for the Clipper.

   One setting chooses the writer, SCRIPT_MODEL, as "provider:model":
   "openrouter:google/gemini-3.1-flash-lite" or "google:…". Another
   chooses the picture model, IMAGE_MODEL, on the same two providers, and
   a third the voice model, SPEECH_MODEL, on Google alone; a fourth, TRANSCRIBE_MODEL, also
   on Google alone, chooses the model that writes down a talk. Each provider's
   key is read here and handed over by name, so the settings the studio
   reads are all in .env.example and none is picked up from the
   environment behind its back. Everything is written and drawn on the
   studio's keys: creators bring none of their own.

   This file and the agents under lib/script/agents/ are the only ones that know the AI
   SDK. Changing provider is a change of setting; changing SDK is a change
   of these files. */

export const DEFAULT_SCRIPT_MODEL = "openrouter:google/gemini-3.1-flash-lite"
export const DEFAULT_IMAGE_MODEL = "openrouter:google/gemini-3.1-flash-lite-image"
export const DEFAULT_SPEECH_MODEL = "google:gemini-2.5-flash-preview-tts"
export const DEFAULT_TRANSCRIBE_MODEL = "google:gemini-transcribe-1"

export const PROVIDERS = ["openrouter", "google"] as const
export type Provider = (typeof PROVIDERS)[number]

export class ModelNotConfigured extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ModelNotConfigured"
  }
}

const STUDIO_KEYS = {
  openrouter: { key: () => process.env.OPENROUTER_API_KEY, setting: "OPENROUTER_API_KEY" },
  google: { key: () => process.env.GOOGLE_GENERATIVE_AI_API_KEY, setting: "GOOGLE_GENERATIVE_AI_API_KEY" },
} as const satisfies Record<Provider, unknown>

type Chosen = { name: string; provider: Provider; id: string; key: string | undefined }

/** Reads a "provider:model" setting; the model's own id may hold a slash ("google/gemini-…"). */
function choose(setting: string, value: string | undefined, fallback: string, allowed: readonly Provider[], shape: string): Chosen {
  const name = value?.trim() || fallback
  const colon = name.indexOf(":")
  const provider = name.slice(0, colon)
  const id = name.slice(colon + 1)
  if (colon < 1 || !id || !(allowed as readonly string[]).includes(provider)) {
    throw new ModelNotConfigured(`${setting} is "${name}". It should be ${shape}, like "${fallback}" (providers: ${allowed.join(", ")}).`)
  }
  return { name, provider: provider as Provider, id, key: STUDIO_KEYS[provider as Provider].key() }
}

function configured(pick: () => Chosen): boolean {
  try {
    return !!pick().key
  } catch {
    return false
  }
}

export type ScriptModel = {
  /** As set: "openrouter:google/gemini-3.1-flash-lite". Saved with each script it writes. */
  name: string
  model: LanguageModel
}

function build(provider: Provider, id: string, apiKey: string): LanguageModel {
  switch (provider) {
    case "openrouter":
      return createOpenRouter({ apiKey })(id)
    case "google":
      return createGoogle({ apiKey })(id)
  }
}

const chosen = () => choose("SCRIPT_MODEL", process.env.SCRIPT_MODEL, DEFAULT_SCRIPT_MODEL, PROVIDERS, "a provider and a model")

/** Whether scripts can be written on this deployment. */
export function isModelConfigured(): boolean {
  return configured(chosen)
}

/** The studio's model. Throws ModelNotConfigured when the setting is wrong or its provider has no key. */
export function scriptModel(): ScriptModel {
  const { name, provider, id, key: apiKey } = chosen()
  if (!apiKey) {
    throw new ModelNotConfigured(`Scripts are written by ${name}, and ${STUDIO_KEYS[provider].setting} is not set on this deployment.`)
  }
  return { name, model: build(provider, id, apiKey) }
}

export type PictureModel = {
  /** As set: "openrouter:google/gemini-3.1-flash-lite-image". */
  name: string
  model: ImageModel
}

const chosenImage = () => choose("IMAGE_MODEL", process.env.IMAGE_MODEL, DEFAULT_IMAGE_MODEL, PROVIDERS, "a provider and a picture model")

/** Whether pictures can be drawn on this deployment. */
export function isImageConfigured(): boolean {
  return configured(chosenImage)
}

/** The studio's picture model. Throws ModelNotConfigured when the setting is wrong or its provider's key is missing. */
export function imageModel(): PictureModel {
  const { name, provider, id, key: apiKey } = chosenImage()
  if (!apiKey) {
    throw new ModelNotConfigured(`Pictures are drawn by ${name}, and ${STUDIO_KEYS[provider].setting} is not set on this deployment.`)
  }
  const model = provider === "openrouter" ? createOpenRouter({ apiKey }).imageModel(id) : createGoogle({ apiKey }).image(id)
  return { name, model }
}

export type VoiceModel = {
  /** As set: "google:gemini-2.5-flash-preview-tts". */
  name: string
  model: SpeechModel
}

const chosenSpeech = () => choose("SPEECH_MODEL", process.env.SPEECH_MODEL, DEFAULT_SPEECH_MODEL, ["google"], "a Google speech model")

/** Whether a voice-over can be recorded on this deployment. */
export function isSpeechConfigured(): boolean {
  return configured(chosenSpeech)
}

/** The studio's voice model. Throws ModelNotConfigured when the setting is wrong or Google's key is missing. */
export function speechModel(): VoiceModel {
  const { name, id, key: apiKey } = chosenSpeech()
  if (!apiKey) {
    throw new ModelNotConfigured(`The voice-over is read by ${name}, and ${STUDIO_KEYS.google.setting} is not set on this deployment.`)
  }
  return { name, model: createGoogle({ apiKey }).speech(id) }
}

export type Transcriber = {
  /** As set: "google:gemini-transcribe-1". Saved with each transcript it writes. */
  name: string
  /** The model's own id, and the key it is asked with: the transcriber is asked directly, not through the SDK (agents/transcribe.ts). */
  id: string
  apiKey: string
}

const chosenTranscriber = () =>
  choose("TRANSCRIBE_MODEL", process.env.TRANSCRIBE_MODEL, DEFAULT_TRANSCRIBE_MODEL, ["google"], "a Google transcription model")

/** Whether a talk can be written down on this deployment. */
export function isTranscriberConfigured(): boolean {
  return configured(chosenTranscriber)
}

/** The studio's transcriber. Throws ModelNotConfigured when the setting is wrong or Google's key is missing. */
export function transcriber(): Transcriber {
  const { name, id, key: apiKey } = chosenTranscriber()
  if (!apiKey) {
    throw new ModelNotConfigured(`Talks are written down by ${name}, and ${STUDIO_KEYS.google.setting} is not set on this deployment.`)
  }
  return { name, id, apiKey }
}
