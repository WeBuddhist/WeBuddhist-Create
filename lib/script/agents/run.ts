import "server-only"
import { APICallError } from "ai"

import type { Cost, SearchStage } from "@/lib/library/search"
import { ModelNotConfigured } from "@/lib/script/model"

/* What every agent's run has in common: the events it reports, the error
   it ends with when there is nothing to return, the limits it keeps to,
   and how a failure is put into words for the creator.

   The agents are the files beside this one. Each is an expert at one
   stage of a story (lib/script/agents/story.ts plans it, script.ts
   writes it), built on the AI SDK as one model in a loop with, at most, one tool. These files and
   lib/script/model.ts are the only ones that know the SDK. */

/** Model rounds in one run: the searches, and the writing. */
export const MAX_STEPS = 8
/** Searches in one run. After the last, the model has to write with what it has. */
export const MAX_SEARCHES = 5
/** Shorter than RUN_TIMEOUT_MS (lib/script/rules.ts), so a run that is stopped says so itself. */
export const RUN_LIMIT_MS = 8 * 60_000
export const SEARCH_LIMIT_MS = 90_000

/** A passage a search read and handed to the model. */
export type ReadPassage = {
  /** The id the model cites it by: "p3". */
  key: string
  /** The title of its text, and its number within it. */
  title: string
  reference: string | null
  /** The query that found it. */
  query: string
  /** False when an earlier search of this run had found it already. */
  fresh: boolean
}

/* What happens during a run, for whoever is watching it. A search is three
   stages (lib/library/search.ts), and each says what it came to and what
   it cost as it ends: `matched`, `chosen`, `found`. A search the library
   did not answer ends with `unanswered` instead, wherever it had got to. */
export type RunEvent =
  /** The model is searching the library for these words. Anything it wrote before was not the script. */
  | { type: "searching"; queries: string[] }
  /** `matched`: the library's search has answered each query. `chosen`: passages were chosen from the places matched. */
  | SearchStage
  /** The passages were read and handed to the model. `passages` of them it had not seen yet. */
  | ({ type: "found"; passages: number; read: ReadPassage[] } & Cost)
  /** The library could not be reached, and the search ended with nothing. */
  | { type: "unanswered" }
  /** The next piece of the script. */
  | { type: "text"; delta: string }

/** A run that ended without a result, for a reason the creator should read. */
export class RunError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "RunError"
  }
}

/** Token counts and the like, with anything that is not a number left out. */
export const counted = (numbers: Record<string, number | undefined>) =>
  Object.fromEntries(Object.entries(numbers).filter((entry): entry is [string, number] => Number.isFinite(entry[1])))

/** Whether asking the model again a little later could end differently: it was busy, unreachable, or took too long. */
export function mayPass(error: unknown): boolean {
  if (error instanceof RunError || error instanceof ModelNotConfigured) return false
  if (APICallError.isInstance(error)) return error.statusCode === undefined || error.statusCode === 429 || error.statusCode >= 500
  return error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")
}

/** Why a run failed, in words for the creator: a run that writes a script, or a search of the Library tool (finder.ts). What actually happened goes to the log. */
export function explain(error: unknown, run: "script" | "search" = "script"): string {
  if (error instanceof RunError || error instanceof ModelNotConfigured) return error.message
  console.error(`${run === "search" ? "library: the search" : "script: the run"} failed`, error)
  if (APICallError.isInstance(error)) {
    if (error.statusCode === 429 || error.statusCode === 529) return "The AI service is busy just now. Try again in a minute."
    if (error.statusCode === 401 || error.statusCode === 403)
      return "The AI service refused the studio's key. This needs fixing on our side."
    return "The AI service did not answer. Try again in a minute."
  }
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
    return run === "search"
      ? "The search took too long and was stopped. Try again, or ask for something narrower."
      : "Writing took too long and was stopped. Try again, or ask for a shorter script."
  }
  return run === "search" ? "Something went wrong while searching. Try again." : "Something went wrong while writing the script. Try again."
}
