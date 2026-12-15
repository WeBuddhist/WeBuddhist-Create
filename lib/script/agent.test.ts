import { APICallError, simulateReadableStream } from "ai"
import { MockLanguageModelV4 } from "ai/test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { resetLibrary } from "@/lib/library/client"
import { explain, RunError, writeScript, type RunEvent } from "@/lib/script/agent"
import { checkKey, KeyNotAccepted, ModelNotConfigured, modelWithKey, scriptModel } from "@/lib/script/model"
import { english, hit, library, type Shelf } from "@/tests/fake-library"

/* The agent, run against a model that says what the test tells it to and
   a library held in memory. What is tested is everything around the
   model: what it is offered, what its searches return to it, what is
   reported while it works, and what is kept of what it wrote. */

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const finish = (reason: "stop" | "tool-calls" | "content-filter") => ({
  type: "finish" as const,
  finishReason: { unified: reason, raw: undefined },
  logprobs: undefined,
  usage,
})

/** A round in which the model writes `pieces`. */
const says = (...pieces: string[]) => ({
  stream: simulateReadableStream({
    chunks: [
      { type: "text-start" as const, id: "text-1" },
      ...pieces.map((delta) => ({ type: "text-delta" as const, id: "text-1", delta })),
      { type: "text-end" as const, id: "text-1" },
      finish("stop"),
    ],
  }),
})

let calls = 0
/** A round in which the model searches the library, after saying `aside` if given. */
const searches = (queries: string[], aside?: string) => ({
  stream: simulateReadableStream({
    chunks: [
      ...(aside
        ? [
            { type: "text-start" as const, id: "text-1" },
            { type: "text-delta" as const, id: "text-1", delta: aside },
            { type: "text-end" as const, id: "text-1" },
          ]
        : []),
      { type: "tool-call" as const, toolCallId: `call-${++calls}`, toolName: "search_library", input: JSON.stringify({ queries }) },
      finish("tool-calls"),
    ],
  }),
})

const labelled = (labels: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(labels) }],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage: { ...usage, inputTokens: { ...usage.inputTokens, total: 10 }, outputTokens: { ...usage.outputTokens, total: 5 } },
  warnings: [],
})
const labels = { title: "A label's title", tags: ["Anger", "patience"], language: "en" }

type Rounds = ConstructorParameters<typeof MockLanguageModelV4>[0]
const model = (doStream: NonNullable<Rounds>["doStream"], doGenerate: NonNullable<Rounds>["doGenerate"] = labelled(labels)) =>
  new MockLanguageModelV4({ doStream, doGenerate })

const run = async (mock: MockLanguageModelV4, prompt = "a script on anger") => {
  const events: RunEvent[] = []
  const result = await writeScript({ prompt, durationSeconds: 120 }, (event) => events.push(event), { name: "test:model", model: mock })
  return { result, events }
}

const shelf: Shelf = {
  searches: {
    anger: [hit("dhp", ["s1"], 3), hit("bca", ["s2"], 2)],
    hatred: [hit("dhp", ["s1"], 4), hit("dhp", ["s3"], 1)],
  },
  texts: { dhp: english("The Dhammapada"), bca: english("The Way of the Bodhisattva") },
  segments: {
    s1: { lines: ["Hatred is never appeased by hatred in this world."], reference: "1-5" },
    s2: { lines: ["There is no evil like hatred."], reference: "6-2" },
    s3: { lines: ["Conquer anger with non-anger."], reference: "17-3" },
  },
}

/** What the model was sent in its `round`th round (from 0), as text. */
const sent = (mock: MockLanguageModelV4, round: number) => JSON.stringify(mock.doStreamCalls[round].prompt)

beforeEach(() => {
  process.env.LIBRARY_API_KEY = "library-key"
  resetLibrary()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("writing a script", () => {
  it("searches when the model asks, writes, and keeps the passages it cited", async () => {
    library(shelf)
    const mock = model([
      searches(["anger"]),
      says(
        "# Putting anger down\n\n",
        "The Dhammapada says, “Hatred is never appeased by hatred in this world.” [[p1]]",
        "\n\nSo we begin with patience.",
      ),
    ])
    const { result, events } = await run(mock)

    const ms = expect.any(Number)
    expect(events).toEqual([
      { type: "searching", queries: ["anger"] },
      // Asked, chosen and read, each with the requests it sent to the library.
      { type: "matched", queries: [{ query: "anger", hits: 2 }], requests: 1, ms },
      { type: "chosen", passages: 2, texts: 2, requests: 2, ms },
      {
        type: "found",
        passages: 2,
        read: [
          { key: "p1", title: "The Dhammapada", reference: "1-5", query: "anger", fresh: true },
          { key: "p2", title: "The Way of the Bodhisattva", reference: "6-2", query: "anger", fresh: true },
        ],
        // The texts are known by now, so reading asks only for the segments.
        requests: 4,
        ms,
      },
      { type: "text", delta: "# Putting anger down\n\n" },
      { type: "text", delta: "The Dhammapada says, “Hatred is never appeased by hatred in this world.” [[p1]]" },
      { type: "text", delta: "\n\nSo we begin with patience." },
    ])
    expect(result).toEqual({
      title: "Putting anger down",
      body: "The Dhammapada says, “Hatred is never appeased by hatred in this world.” [[p1]]\n\nSo we begin with patience.",
      language: "en",
      sources: [
        {
          key: "p1",
          title: "The Dhammapada",
          reference: "1-5",
          text: "Hatred is never appeased by hatred in this world.",
          textId: "dhp",
          editionId: "edition-of-dhp",
          segmentIds: ["s1"],
        },
      ],
      tags: ["Anger", "patience"],
      model: "test:model",
      usage: { inputTokens: 210, outputTokens: 85, searches: 1, passagesFound: 2 },
    })
  })

  it("tells the model the request and the length, and offers it the one tool", async () => {
    library(shelf)
    const mock = model([says("# Title\n\nWords.")])
    await run(mock, "a script on anger for teenagers")

    expect(sent(mock, 0)).toContain("a script on anger for teenagers")
    expect(sent(mock, 0)).toContain("2 min, which is about 280 words")
    expect(mock.doStreamCalls[0].tools?.map((tool) => tool.name)).toEqual(["search_library"])
  })

  it("hands a search's passages to the model by key, with what each query matched", async () => {
    library(shelf)
    const mock = model([searches(["anger", "wrath"]), says("# Title\n\nWords.")])
    await run(mock)

    const round = sent(mock, 1)
    expect(round).toContain("Hatred is never appeased by hatred in this world.")
    expect(round).toMatch(/"id":"p1","title":"The Dhammapada","reference":"1-5"/)
    expect(round).toMatch(/"id":"p2","title":"The Way of the Bodhisattva"/)
    expect(round).toMatch(/"query":"anger","places":2/)
    expect(round).toMatch(/"query":"wrath","places":0/)
  })

  it("numbers passages on through later searches, and knows one it has seen", async () => {
    library(shelf)
    const mock = model([searches(["anger"]), searches(["hatred"]), says("# Title\n\nOne. [[p1]] Two. [[p3]]")])
    const { result, events } = await run(mock)

    // "hatred" finds s1 again (p1 already) and s3, which is new.
    const found = events.filter((event) => event.type === "found")
    expect(found.map((event) => event.passages)).toEqual([2, 1])
    expect(found[1].read.map((passage) => [passage.key, passage.query, passage.fresh])).toEqual([
      ["p1", "hatred", false],
      ["p3", "hatred", true],
    ])
    expect(result.sources.map((source) => [source.key, source.segmentIds[0]])).toEqual([
      ["p1", "s1"],
      ["p3", "s3"],
    ])
    expect(result.usage).toMatchObject({ searches: 2, passagesFound: 3 })
  })

  it("takes out a mark that names no passage the library returned", async () => {
    library(shelf)
    const mock = model([searches(["anger"]), says("# Title\n\nReal. [[p2]] Made up. [[p9]] Both. [[p1, p7]]")])
    const { result } = await run(mock)

    expect(result.body).toBe("Real. [[p2]] Made up. Both. [[p1]]")
    expect(result.sources.map((source) => source.key)).toEqual(["p2", "p1"])
    expect(result.sources[0]).toMatchObject({ title: "The Way of the Bodhisattva", editionId: "edition-of-bca" })
  })

  it("keeps the visual cues with the words, and the marks among them", async () => {
    library(shelf)
    const cued =
      "[Visual: a courtyard at dawn, wide shot]\nThe Dhammapada says, “Hatred is never appeased by hatred.” [[p1]]\n\n[Visual: hands at rest]\nSo we begin. [[p9]]"
    const mock = model([searches(["anger"]), says("# Title\n\n", cued)])
    const { result } = await run(mock)

    expect(result.body).toBe(cued.replace(" [[p9]]", ""))
    expect(result.sources.map((source) => source.key)).toEqual(["p1"])
    expect(sent(mock, 0)).toContain("[Visual:")
  })

  it("writes without searching when the model sees no need", async () => {
    const seen = library(shelf)
    const { result, events } = await run(model([says("# Welcome\n\nThank you for being here.")]))

    expect(seen).toHaveLength(0)
    expect(events).toEqual([{ type: "text", delta: "# Welcome\n\nThank you for being here." }])
    expect(result).toMatchObject({ title: "Welcome", body: "Thank you for being here.", sources: [] })
  })

  it("keeps only the last round as the script: words before a search are not it", async () => {
    library(shelf)
    const mock = model([searches(["anger"], "Let me look in the library."), says("# Title\n\nThe script.")])
    const { result, events } = await run(mock)

    expect(result.body).toBe("The script.")
    // The page drops what it has shown when a search starts.
    expect(events.map((event) => event.type)).toEqual(["text", "searching", "matched", "chosen", "found", "text"])
  })

  it("stops offering searches after the fifth", async () => {
    library(shelf)
    const mock = model([
      searches(["anger"]),
      searches(["hatred"]),
      searches(["wrath"]),
      searches(["rage"]),
      searches(["fury"]),
      says("# Title\n\nWords."),
    ])
    const { result } = await run(mock)

    expect(mock.doStreamCalls.slice(0, 5).map((call) => call.toolChoice?.type ?? "auto")).toEqual(["auto", "auto", "auto", "auto", "auto"])
    expect(mock.doStreamCalls[5].toolChoice).toEqual({ type: "none" })
    expect(sent(mock, 5)).toContain("This was the last search of this script.")
    expect(result.body).toBe("Words.")
  })
})

describe("when something is missing", () => {
  it("writes without the library when it is not set up, and says so to the model", async () => {
    delete process.env.LIBRARY_API_KEY
    const seen = library(shelf)
    const mock = model([says("# Title\n\nWords. [[p1]]")])
    const { result } = await run(mock)

    expect(seen).toHaveLength(0)
    expect(mock.doStreamCalls[0].tools ?? []).toEqual([])
    expect(sent(mock, 0)).toContain("The library cannot be searched today")
    expect(result).toMatchObject({ body: "Words.", sources: [] })
  })

  it("tells the model when the library does not answer, and still gets a script", async () => {
    library({ searches: { anger: 503 } })
    const mock = model([searches(["anger"]), says("# Title\n\nIn my own words.")])
    const { result, events } = await run(mock)

    expect(events.slice(0, 3)).toEqual([
      { type: "searching", queries: ["anger"] },
      {
        type: "matched",
        queries: [{ query: "anger", hits: 0, failed: true }],
        requests: 1,
        ms: expect.any(Number),
      },
      { type: "unanswered" },
    ])
    expect(sent(mock, 1)).toContain("The library could not be reached.")
    expect(result).toMatchObject({ body: "In my own words.", sources: [] })
  })

  it("saves a script that could not be labelled, under its own heading", async () => {
    const mock = model([says("# Putting anger down\n\nWords.")], async () => {
      throw new Error("no labels today")
    })
    const { result } = await run(mock)
    expect(result).toMatchObject({ title: "Putting anger down", tags: [], language: null, usage: { inputTokens: 100, outputTokens: 40 } })
  })

  it("titles a script that has no heading from its label, or failing that from the request", async () => {
    expect((await run(model([says("Words with no heading.")]))).result).toMatchObject({
      title: "A label's title",
      body: "Words with no heading.",
    })
    const unlabelled = model([says("Words with no heading.")], labelled({ nothing: "useful" }))
    expect((await run(unlabelled)).result).toMatchObject({ title: "a script on anger", tags: [] })
  })

  it("does not take a made-up language code", async () => {
    const mock = model([says("# Title\n\nWords.")], labelled({ ...labels, language: "Tibetan (Lhasa)" }))
    expect((await run(mock)).result.language).toBeNull()
  })
})

describe("a run that fails", () => {
  it("is an error the creator can read when the model writes nothing", async () => {
    await expect(run(model([says("# Only a title")]))).rejects.toThrow(RunError)
    await expect(run(model([says("  ")]))).rejects.toThrow(/without writing a script/)
  })

  it("says so when the model's provider declines", async () => {
    const declined = { stream: simulateReadableStream({ chunks: [finish("content-filter")] }) }
    await expect(run(model([declined]))).rejects.toThrow(/declined/)
  })

  it("passes on the provider's failure, which is explained in plain words", async () => {
    const failure = (statusCode: number) =>
      new APICallError({ message: "upstream", url: "https://api.example", requestBodyValues: {}, statusCode, isRetryable: false })
    const mock = model(async () => {
      throw failure(401)
    })
    const error = await run(mock).catch((caught: unknown) => caught)

    expect(explain(error)).toMatch(/refused the studio's key/)
    expect(explain(failure(429))).toMatch(/busy/)
    expect(explain(failure(500))).toMatch(/did not answer/)
    // On the creator's own key the refusal is theirs to fix.
    expect(explain(error, { ownKey: true })).toMatch(/refused your key/)
    expect(explain(failure(429), { ownKey: true })).toMatch(/your key has reached its limit/)
    expect(explain(new RunError("As written."))).toBe("As written.")
    expect(explain(new TypeError("undefined is not a function"))).toBe("Something went wrong while writing the script. Try again.")
  })
})

describe("choosing the model", () => {
  const settings = ["SCRIPT_MODEL", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"]
  beforeEach(() => settings.forEach((name) => delete process.env[name]))
  afterEach(() => settings.forEach((name) => delete process.env[name]))

  it("is Claude unless set otherwise, and needs that provider's key", () => {
    expect(() => scriptModel()).toThrow(ModelNotConfigured)
    expect(() => scriptModel()).toThrow(/ANTHROPIC_API_KEY is not set/)
    process.env.ANTHROPIC_API_KEY = "key"
    expect(scriptModel().name).toBe("anthropic:claude-sonnet-5-5")
  })

  it("follows SCRIPT_MODEL to another provider", () => {
    process.env.SCRIPT_MODEL = "openai:some-model"
    process.env.ANTHROPIC_API_KEY = "key"
    expect(() => scriptModel()).toThrow(/OPENAI_API_KEY is not set/)
    process.env.OPENAI_API_KEY = "key"
    expect(scriptModel()).toMatchObject({ name: "openai:some-model", model: { modelId: "some-model" } })
    process.env.SCRIPT_MODEL = "google:another"
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "key"
    expect(scriptModel()).toMatchObject({ model: { modelId: "another" } })
  })

  it("refuses a setting it cannot read", () => {
    for (const wrong of ["claude-opus-5-5", "mistral:large", "anthropic:", ":model"]) {
      process.env.SCRIPT_MODEL = wrong
      expect(() => scriptModel()).toThrow(/should be a provider and a model/)
    }
  })

  it("writes on a creator's own key with the model they chose", () => {
    expect(modelWithKey("google", "gemini-3.5-flash", "AIza-key")).toMatchObject({
      name: "google:gemini-3.5-flash",
      own: true,
      model: { modelId: "gemini-3.5-flash" },
    })
    // The studio's own key is never the creator's.
    process.env.ANTHROPIC_API_KEY = "key"
    expect(scriptModel().own).toBe(false)
  })
})

describe("checking a creator's key", () => {
  const refusing = (statusCode: number) =>
    new MockLanguageModelV4({
      doGenerate: async () => {
        throw new APICallError({ message: "upstream", url: "https://api.example", requestBodyValues: {}, statusCode, isRetryable: false })
      },
    })
  const answering = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text" as const, text: "OK" }],
      finishReason: { unified: "stop" as const, raw: undefined },
      usage: {
        inputTokens: { total: 8, noCache: 8, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    }),
  })

  it("passes a key the service answers on", async () => {
    await expect(checkKey("anthropic", "sk-ant-key", answering)).resolves.toBeUndefined()
  })

  it("says, in the service's name, when the key is refused, when the model is not on the account, and when nothing answered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    await expect(checkKey("anthropic", "sk-ant-key", refusing(401))).rejects.toThrow(KeyNotAccepted)
    await expect(checkKey("anthropic", "sk-ant-key", refusing(401))).rejects.toThrow(/Anthropic did not accept this key/)
    await expect(checkKey("openai", "sk-key", refusing(404))).rejects.toThrow(/cannot use the model gpt-6.2-astra/)
    await expect(checkKey("google", "AIza-key", refusing(500))).rejects.toThrow(/Google could not be reached/)
    vi.restoreAllMocks()
  })
})
