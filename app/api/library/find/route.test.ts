import { MockLanguageModelV4 } from "ai/test"
import { eq } from "drizzle-orm"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { STARTING_CREDITS } from "@/lib/credits/rules"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { resetLibrary } from "@/lib/library/client"
import { ModelNotConfigured } from "@/lib/script/model"
import { findOrCreateUser } from "@/lib/users"
import { english, hit, library } from "@/tests/fake-library"

import { POST, type FindLine } from "./route"

/* The Library tool's search from the outside: a question in, lines out,
   with a model that says what the test tells it to. Nothing of the search
   is saved; what the database shows is the credit it took. */

let caller: CurrentUser | null
let model: MockLanguageModelV4 | Error

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => caller }))
vi.mock("@/lib/script/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/script/model")>()),
  scriptModel: () => {
    if (model instanceof Error) throw model
    return { name: "test:model", model }
  },
}))

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 40, text: 40, reasoning: undefined },
}
const says = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage,
  warnings: [],
})
const searches = (queries: string[]) => ({
  content: [{ type: "tool-call" as const, toolCallId: "call-1", toolName: "search_library", input: JSON.stringify({ queries }) }],
  finishReason: { unified: "tool-calls" as const, raw: undefined },
  usage,
  warnings: [],
})

const ask = (body: unknown) =>
  POST(
    new Request("http://localhost/api/library/find", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
  )

/** The lines of an answer, once it has ended. */
const linesOf = async (response: Response) =>
  (await response.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as FindLine)

const creditsLeft = async () => (await db().select({ credits: users.credits }).from(users).where(eq(users.id, caller!.id)))[0].credits

beforeEach(async () => {
  await db().delete(users)
  const row = await findOrCreateUser(db(), { uid: "uid-1", email: "creator@example.com", name: "A creator", picture: null })
  caller = { id: row.id, email: row.email, name: row.name } as CurrentUser
  process.env.LIBRARY_API_KEY = "library-key"
  resetLibrary()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
afterAll(async () => {
  await db().$client.end()
})

describe("searching the WeBuddhist library from the Library tool", () => {
  it("streams the search as it goes, then the passages chosen", async () => {
    library({
      searches: { anger: [hit("dhp", ["s1"])] },
      texts: { dhp: english("The Dhammapada") },
      segments: { s1: { lines: ["Hatred is never appeased by hatred."], reference: "1-5" } },
    })
    model = new MockLanguageModelV4({ doGenerate: [searches(["anger"]), says({ chosen: [{ id: "p1", why: "On hatred." }] })] })

    const response = await ask({ question: "  What did the Buddha say about anger?  " })
    expect(response.headers.get("Content-Type")).toContain("application/x-ndjson")
    const lines = await linesOf(response)

    expect(lines.map((line) => line.type)).toEqual(["searching", "matched", "chosen", "found", "done"])
    expect(lines.at(-1)).toEqual({
      type: "done",
      note: null,
      passages: [
        expect.objectContaining({ key: "p1", title: "The Dhammapada", text: "Hatred is never appeased by hatred.", why: "On hatred." }),
      ],
    })
    expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toContain("What did the Buddha say about anger?")
    expect(await creditsLeft()).toBe(STARTING_CREDITS - 1)
  })

  it("ends with a message the creator can read when the search fails", async () => {
    library({})
    model = new MockLanguageModelV4({ doGenerate: [says("not an answer")] })
    const lines = await linesOf(await ask({ question: "anger" }))
    expect(lines.at(-1)).toEqual({ type: "failed", message: expect.stringMatching(/without choosing any passages/) })
    // A search that found nothing to give takes nothing.
    expect(await creditsLeft()).toBe(STARTING_CREDITS)
  })

  it("refuses a creator with no credits left, before anything is asked of the model", async () => {
    await db().update(users).set({ credits: 0 })
    model = new MockLanguageModelV4({ doGenerate: [says({ chosen: [] })] })
    const response = await ask({ question: "anger" })
    expect(response.status).toBe(402)
    expect(await response.json()).toEqual({ error: "out_of_credits", message: expect.stringMatching(/no credits left/) })
    expect(model.doGenerateCalls).toHaveLength(0)
  })

  it("refuses before anything starts: signed out, nothing asked, no library, no model", async () => {
    model = new MockLanguageModelV4({ doGenerate: [says({ chosen: [] })] })

    caller = null
    expect((await ask({ question: "anger" })).status).toBe(401)
    caller = { id: "user-1" } as CurrentUser

    const empty = await ask({ question: "   " })
    expect(empty.status).toBe(400)
    expect(await empty.json()).toMatchObject({ message: "Say what you are looking for." })
    expect((await ask({ question: "x".repeat(2_001) })).status).toBe(400)

    delete process.env.LIBRARY_API_KEY
    const off = await ask({ question: "anger" })
    expect(off.status).toBe(503)
    expect(await off.json()).toMatchObject({ error: "library_off" })
    process.env.LIBRARY_API_KEY = "library-key"

    model = new ModelNotConfigured("no model")
    expect(await (await ask({ question: "anger" })).json()).toMatchObject({ error: "model_off" })
  })
})
