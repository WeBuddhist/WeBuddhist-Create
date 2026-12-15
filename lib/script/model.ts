import "server-only"
import { createAnthropic } from "@ai-sdk/anthropic"
import { createGoogle } from "@ai-sdk/google"
import { createOpenAI } from "@ai-sdk/openai"
import { APICallError, generateText, type LanguageModel } from "ai"

import { defaultModel, PROVIDERS, type Provider } from "@/lib/script/providers"

/* Which model writes scripts.

   The studio's own: one setting chooses it, SCRIPT_MODEL, as
   "provider:model": "anthropic:claude-sonnet-5-5", "openai:…", "google:…".
   Each provider's key is read here and handed over by name, so the
   settings the studio reads are all in .env.example and none is picked up
   from the environment behind its back.

   A creator's own: a key they brought for one of the services
   (lib/model-keys.ts) writes with whichever of that service's models
   they chose, from the list in lib/script/providers.ts.

   This file and lib/script/agent.ts are the only ones that know the AI
   SDK. Changing provider is a change of setting; changing SDK is a change
   of these two files. */

export const DEFAULT_SCRIPT_MODEL = "anthropic:claude-sonnet-5-5"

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
  /** True when the key is the creator's own, so a refusal is theirs to fix. */
  own: boolean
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
      `SCRIPT_MODEL is "${name}". It should be a provider and a model, like "${DEFAULT_SCRIPT_MODEL}" (providers: ${Object.keys(STUDIO_KEYS).join(", ")}).`,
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

/** The studio's own name for its model, "anthropic:claude-sonnet-5-5", whether or not its key is set. Throws ModelNotConfigured when the setting cannot be read. */
export const studioModelName = () => chosen().name

/** The studio's model, which writes scripts on the studio's key. Throws ModelNotConfigured when the setting is wrong or its provider has no key. */
export function scriptModel(): ScriptModel {
  const { name, provider, id, key: apiKey } = chosen()
  if (!apiKey) {
    throw new ModelNotConfigured(`Scripts are written by ${name}, and ${STUDIO_KEYS[provider].setting} is not set on this deployment.`)
  }
  return { name, model: build(provider, id, apiKey), own: false }
}

/** One of `provider`'s models (lib/script/providers.ts) on the creator's own key. */
export function modelWithKey(provider: Provider, modelId: string, apiKey: string): ScriptModel {
  return { name: `${provider}:${modelId}`, model: build(provider, modelId, apiKey), own: true }
}

/** A key the service would not write with, for the reason in its message. */
export class KeyNotAccepted extends Error {
  constructor(message: string) {
    super(message)
    this.name = "KeyNotAccepted"
  }
}

/** Asks the service for one word on `apiKey`, so a key is refused when it is pasted and not when a script is waited on. `using` is for tests. */
export async function checkKey(
  provider: Provider,
  apiKey: string,
  using: LanguageModel = modelWithKey(provider, defaultModel(provider).id, apiKey).model,
): Promise<void> {
  const { name } = PROVIDERS[provider]
  try {
    await generateText({
      model: using,
      prompt: "Reply with the one word OK.",
      maxOutputTokens: 16,
      abortSignal: AbortSignal.timeout(30_000),
    })
  } catch (error) {
    if (APICallError.isInstance(error) && (error.statusCode === 401 || error.statusCode === 403)) {
      throw new KeyNotAccepted(`${name} did not accept this key. Check that you copied all of it and that it is still active.`)
    }
    if (APICallError.isInstance(error) && error.statusCode === 404) {
      throw new KeyNotAccepted(`${name} accepted the key, but this account cannot use the model ${defaultModel(provider).id}.`)
    }
    console.error(`model-keys: ${provider} could not be asked to check a key`, error)
    throw new KeyNotAccepted(`${name} could not be reached to check the key. Try again in a minute.`)
  }
}
