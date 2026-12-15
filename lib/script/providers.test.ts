import { describe, expect, it } from "vitest"

import { defaultModel, keyHint, keyProblem, modelName, ownChoice, ownModel, parseChoice, providerOf } from "@/lib/script/providers"

describe("a model choice", () => {
  it("is the studio's model or one of a service's models on the creator's own key, and nothing else", () => {
    expect(parseChoice("studio")).toBe("studio")
    expect(parseChoice("own:google:gemini-3.5-flash")).toBe("own:google:gemini-3.5-flash")
    expect(parseChoice(ownChoice("anthropic", defaultModel("anthropic").id))).toBe("own:anthropic:claude-opus-5-5")
    for (const wrong of ["own:google", "own:mistral:large", "own:google:gemini-1.0-pro", "own:", "google", "", null, 3, "studio:google"]) {
      expect(parseChoice(wrong)).toBeNull()
    }
  })

  it("names its provider and model", () => {
    expect(providerOf("studio")).toBeNull()
    expect(ownModel("studio")).toBeNull()
    expect(providerOf("own:openai:gpt-6.2-sol")).toBe("openai")
    expect(ownModel("own:openai:gpt-6.2-sol")).toEqual({ provider: "openai", model: { id: "gpt-6.2-sol", name: "GPT-6.2 Sol" } })
  })
})

describe("naming a model", () => {
  it("gives a known model its name, with or without its provider, and a new one its id", () => {
    expect(modelName("anthropic:claude-opus-5-5")).toBe("Claude Opus 5.5")
    expect(modelName("gemini-3.1-pro-preview")).toBe("Gemini 3.1 Pro")
    expect(modelName("google:gemini-9")).toBe("gemini-9")
  })
})

describe("a key as typed", () => {
  it("is refused before it is tried when it cannot be one", () => {
    expect(keyProblem("anthropic", "  ")).toMatch(/Paste the key/)
    expect(keyProblem("anthropic", "sk-ant-abc def")).toMatch(/no spaces/)
    expect(keyProblem("google", "sk-ant-abc")).toMatch(/begins with “AIza”/)
    expect(keyProblem("openai", "sk-abc")).toBeNull()
    expect(keyProblem("anthropic", " sk-ant-abc ")).toBeNull()
  })

  it("is remembered by its last characters only", () => {
    expect(keyHint("sk-ant-api03-abcdefgh1234")).toBe("1234")
  })
})
