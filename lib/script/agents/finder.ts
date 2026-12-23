import "server-only"
import { generateText, isStepCount, Output } from "ai"
import { z } from "zod"

import { libraryTool, LIBRARY_INSTRUCTIONS, openShelf, sourcesOf } from "@/lib/script/agents/library-tool"
import { MAX_SEARCHES, MAX_STEPS, RUN_LIMIT_MS, RunError, SEARCH_LIMIT_MS, type RunEvent } from "@/lib/script/agents/run"
import { scriptModel, type ScriptModel } from "@/lib/script/model"
import type { ScriptSource } from "@/lib/script/rules"

/* The Library tool's agent (app/[locale]/studio/library), kept beside the story
   agents because only the files here know the AI SDK. A creator asks in
   their own words ("what did the Buddha say about anger?") and is
   answered with passages of the WeBuddhist library to quote, each with a
   line on why it answers.

   The library's search is literal (lib/library/search.ts), so a question
   cannot be sent to it as it stands. The model does what the writer does:
   it searches with the search_library tool the story agents use, in short
   words, as often as it needs, and then chooses from what came back. It
   chooses by id, and an id the searches did not return is dropped, as a
   script's citation would be (lib/script/citations.ts): nothing reaches
   the creator that the library did not give. */

export const MAX_FOUND = 8

const INSTRUCTIONS = `You help Buddhist content creators find passages to quote. A creator asks in their own words for what they are looking for: a teaching, a theme, a saying they half remember, verses for a talk. You search the library and choose the passages that answer them.

# The library

${LIBRARY_INSTRUCTIONS}

Search before you choose: you have no passages until the tool returns them. Search again with other words when the first passages miss the point.

# Choosing

- Choose only passages that speak to what was asked, the best first, at most ${MAX_FOUND}. Fewer good passages are better than many loose ones.
- A passage that merely contains the searched word is not enough: it has to say something the creator could quote on the subject.
- For each, write one short sentence on why it answers the request, in the language of the request. Say what the passage says, not that it is relevant.
- When nothing that came back answers the request, choose nothing and say in the note, in one sentence, what the library did have or what to ask instead. Do not stretch a passage to fit.`

const answer = z.object({
  chosen: z
    .array(
      z.object({
        id: z.string().describe("The passage's id, as the search returned it: p1, p2, ..."),
        why: z.string().describe("One sentence on why this passage answers the request."),
      }),
    )
    .describe(`The passages that answer the request, best first, at most ${MAX_FOUND}.`),
  note: z.string().optional().describe("Only when nothing was chosen: one sentence on what to ask instead."),
})

/** A passage found for the creator, with why it was chosen. */
export type FoundPassage = ScriptSource & { why: string }
export type FindResult = { passages: FoundPassage[]; note: string | null }

/** Passages of the library that answer `question`. Throws RunError (or ModelNotConfigured) when there is nothing to return. */
export async function findPassages(
  question: string,
  emit: (event: RunEvent) => void = () => {},
  using: ScriptModel = scriptModel(),
  signal?: AbortSignal,
): Promise<FindResult> {
  const shelf = openShelf()
  const run = await generateText({
    model: using.model,
    instructions: INSTRUCTIONS,
    prompt: `The creator is looking for:\n${question}`,
    tools: { search_library: libraryTool(shelf, emit, "Choose from what you have.") },
    stopWhen: isStepCount(MAX_STEPS),
    // The last round, and any round after the last search, is for choosing.
    prepareStep: ({ stepNumber }) => (stepNumber >= MAX_STEPS - 1 || shelf.searches >= MAX_SEARCHES ? { toolChoice: "none" } : undefined),
    output: Output.object({ schema: answer }),
    timeout: { totalMs: RUN_LIMIT_MS, toolMs: SEARCH_LIMIT_MS },
    abortSignal: signal,
  }).catch((error: unknown) => {
    if (error instanceof Error && (error.name === "AI_NoObjectGeneratedError" || error.name === "AI_NoOutputGeneratedError")) {
      throw new RunError("The search finished without choosing any passages. Try again.")
    }
    throw error
  })

  if (run.finishReason === "content-filter") {
    throw new RunError("The AI service declined this search. Try wording it differently.")
  }

  const read = new Map(sourcesOf(shelf).map((source) => [source.key, source]))
  const seen = new Set<string>()
  const passages: FoundPassage[] = []
  for (const { id, why } of run.output.chosen) {
    const key = id.trim().toLowerCase()
    const source = read.get(key)
    if (!source || seen.has(key)) continue
    seen.add(key)
    passages.push({ ...source, why: why.trim() })
    if (passages.length === MAX_FOUND) break
  }
  return { passages, note: passages.length === 0 ? run.output.note?.trim() || null : null }
}
