import "server-only"
import { createAnthropic } from "@ai-sdk/anthropic"
import { createGoogle } from "@ai-sdk/google"
import { createOpenAI } from "@ai-sdk/openai"
import type { LanguageModel } from "ai"

/* Which model writes scripts.

   One setting chooses it, SCRIPT_MODEL, as "provider:model":
   "anthropic:claude-sonnet-5-5", "openai:…", "google:…". Each provider's
   key is read here and handed over by name, so the settings the studio
   reads are all in .env.example and none is picked up from the
   environment behind its back. Everything is written on the studio's
   keys: creators bring none of their own.

   This file and the agents under lib/script/agents/ are the only ones that know the AI
   SDK. Changing provider is a change of setting; changing SDK is a change
   of these two files. */

export const DEFAULT_SCRIPT_MODEL = "anthropic:claude-sonnet-5-5"

export const PROVIDERS = ["anthropic", "openai", "google"] as const
export type Provider = (typeof PROVIDERS)[number]

export class ModelNotConfigured extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ModelNotConfigured"
  }
}

const STUDIO_KEYS = {
  anthropic: { key: () => process.env.ANTHROPIC_API_KEY, setting: "ANTHROPIC_API_KEY" },
  openai: { key: () => process.env.OPENAI_API_KEY, setting: "OPENAI_API_KEY" },
  google: { key: () => process.env.GOOGLE_GENERATIVE_AI_API_KEY, setting: "GOOGLE_GENERATIVE_AI_API_KEY" },
} as const satisfies Record<Provider, unknown>

export type ScriptModel = {
  /** As set: "anthropic:claude-sonnet-5-5". Saved with each script it writes. */
  name: string
  model: LanguageModel
}

function build(provider: Provider, id: string, apiKey: string): LanguageModel {
  switch (provider) {
    case "anthropic":
      return createAnthropic({ apiKey })(id)
    case "openai":
      return createOpenAI({ apiKey })(id)
    case "google":
      return createGoogle({ apiKey })(id)
  }
}

function chosen(): { name: string; provider: Provider; id: string; key: string | undefined } {
  const name = process.env.SCRIPT_MODEL?.trim() || DEFAULT_SCRIPT_MODEL
  const colon = name.indexOf(":")
  const provider = name.slice(0, colon)
  const id = name.slice(colon + 1)
  if (colon < 1 || !id || !(provider in STUDIO_KEYS)) {
    throw new ModelNotConfigured(
      `SCRIPT_MODEL is "${name}". It should be a provider and a model, like "${DEFAULT_SCRIPT_MODEL}" (providers: ${PROVIDERS.join(", ")}).`,
    )
  }
  return { name, provider: provider as Provider, id, key: STUDIO_KEYS[provider as Provider].key() }
}

/** Whether scripts can be written on this deployment. */
export function isModelConfigured(): boolean {
  try {
    return !!chosen().key
  } catch {
    return false
  }
}

/** The studio's model. Throws ModelNotConfigured when the setting is wrong or its provider has no key. */
export function scriptModel(): ScriptModel {
  const { name, provider, id, key: apiKey } = chosen()
  if (!apiKey) {
    throw new ModelNotConfigured(`Scripts are written by ${name}, and ${STUDIO_KEYS[provider].setting} is not set on this deployment.`)
  }
  return { name, model: build(provider, id, apiKey) }
}
