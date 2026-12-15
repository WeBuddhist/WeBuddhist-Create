/* The services a script can be written with, in the parts the browser
   and the server both need. Safe to import in the browser.

   The studio writes with one model of its own (SCRIPT_MODEL, read in
   lib/script/model.ts). A creator can also bring a key of their own for
   any of the services here, and then a script is written with whichever
   of that service's models they choose, on their account, billed to them.
   Which of these a request is written with is its ModelChoice. */

export const PROVIDER_IDS = ["anthropic", "google", "openai"] as const
export type Provider = (typeof PROVIDER_IDS)[number]

export type ModelInfo = {
  /** As the service names it in a request. */
  id: string
  /** As creators know it. */
  name: string
}

export type ProviderInfo = {
  /** The company, as creators know it: who the key comes from. */
  name: string
  /** The models a creator's key can write with, the one to start on first. */
  models: readonly ModelInfo[]
  /** How a key from this service begins, for a hint before it is checked. */
  keyPrefix: string
  /** Where a key is made. */
  keysHref: string
}

/* The models offered are a short list, the service's current ones: a
   newer one is a line here. A key is checked with the first of them. */
export const PROVIDERS: Record<Provider, ProviderInfo> = {
  anthropic: {
    name: "Anthropic",
    models: [
      { id: "claude-opus-5-5", name: "Claude Opus 5.5" },
      { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
      { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
    ],
    keyPrefix: "sk-ant-",
    keysHref: "https://platform.claude.com/settings/keys",
  },
  google: {
    name: "Google",
    models: [
      { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro" },
      { id: "gemini-3.5-flash", name: "Gemini 3.5 Flash" },
      { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite" },
    ],
    keyPrefix: "AIza",
    keysHref: "https://aistudio.google.com/apikey",
  },
  openai: {
    name: "OpenAI",
    models: [
      { id: "gpt-6.2-astra", name: "GPT-6.2 Astra" },
      { id: "gpt-6.2-sol", name: "GPT-6.2 Sol" },
    ],
    keyPrefix: "sk-",
    keysHref: "https://platform.openai.com/api-keys",
  },
}

export const isProvider = (value: unknown): value is Provider =>
  typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value)

/** The model a creator's key for `provider` starts on, and is checked with. */
export const defaultModel = (provider: Provider): ModelInfo => PROVIDERS[provider].models[0]

/** The studio's own model, or one of a service's models on the creator's own key. */
export type ModelChoice = "studio" | `own:${Provider}:${string}`

export const ownChoice = (provider: Provider, modelId: string): ModelChoice => `own:${provider}:${modelId}`

/** The service and model a choice names, or null for the studio's model. */
export function ownModel(choice: ModelChoice): { provider: Provider; model: ModelInfo } | null {
  if (choice === "studio") return null
  const [, provider, ...rest] = choice.split(":")
  const id = rest.join(":")
  if (!isProvider(provider)) return null
  const model = PROVIDERS[provider].models.find((candidate) => candidate.id === id)
  return model ? { provider, model } : null
}

/** The provider a choice names, or null for the studio's model. */
export const providerOf = (choice: ModelChoice): Provider | null => ownModel(choice)?.provider ?? null

/** A choice as it came over the wire, or null for anything else, including a model no longer offered. */
export function parseChoice(value: unknown): ModelChoice | null {
  if (value === "studio") return "studio"
  if (typeof value !== "string" || !value.startsWith("own:")) return null
  return ownModel(value as ModelChoice) ? (value as ModelChoice) : null
}

/* The names of the models creators see. A model id that is not here is
   shown as it is, so a deployment set to a newer model needs no change
   here to work; only to read well. */
const MODEL_NAMES: Record<string, string> = Object.fromEntries(
  Object.values(PROVIDERS).flatMap((provider) => provider.models.map((model) => [model.id, model.name])),
)

/** "Claude Opus 5.5" for "anthropic:claude-opus-5-5" or "claude-opus-5-5". */
export function modelName(id: string): string {
  const bare = id.slice(id.indexOf(":") + 1)
  return MODEL_NAMES[bare] ?? bare
}

/* A key is never shown again once saved. What is shown is its last few
   characters, enough to tell two keys apart and no more. */
export const KEY_HINT_LENGTH = 4
export const keyHint = (key: string) => key.slice(-KEY_HINT_LENGTH)

export const MAX_KEY_LENGTH = 500

/** What is wrong with a key as typed, in words, or null when it may be tried. */
export function keyProblem(provider: Provider, key: string): string | null {
  const trimmed = key.trim()
  if (!trimmed) return "Paste the key first."
  if (trimmed.length > MAX_KEY_LENGTH || /\s/.test(trimmed)) return "That does not look like a key: a key is one word, with no spaces."
  const { name, keyPrefix } = PROVIDERS[provider]
  if (!trimmed.startsWith(keyPrefix)) return `A key from ${name} begins with “${keyPrefix}”. Check that you copied all of it.`
  return null
}

/** What the page knows of a service the creator can write with: the end of their saved key, or null when they have none. */
export type ModelOption = { provider: Provider; keyHint: string | null }
