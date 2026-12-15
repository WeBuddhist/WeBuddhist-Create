import "server-only"
import { APICallError, generateText, isStepCount, Output, streamText, tool, type LanguageModel } from "ai"
import { z } from "zod"

import { isLibraryConfigured, MAX_QUERIES, searchLibrary, type Cost, type Passage, type SearchStage } from "@/lib/library/search"
import { settleCitations } from "@/lib/script/citations"
import { ModelNotConfigured, scriptModel, type ScriptModel } from "@/lib/script/model"
import { durationLabel, MAX_TITLE_LENGTH, wordsFor } from "@/lib/script/rules"
import type { RunResult } from "@/lib/scripts"

/* The agent that writes a script.

   It is one model in a loop with one tool. The model reads the creator's
   request, decides whether the library has anything to offer it, searches
   as many times as it finds useful (search_library, below), and then
   writes. Nothing here tells it when to search: it is told what the
   library is for and how its search behaves, and the choice is its own.

   What it may not choose is what counts as scripture. It is told to quote
   and attribute only what the tool returned and to mark each use, and
   after it has written, the marks are checked against what the tool did
   return (lib/script/citations.ts).

   This file and lib/script/model.ts are the only ones that know the AI
   SDK. */

/** Model rounds in one run: the searches, and the writing. */
const MAX_STEPS = 8
/** Searches in one run. After the last, the model has to write with what it has. */
const MAX_SEARCHES = 5
/** Shorter than RUN_TIMEOUT_MS (lib/script/rules.ts), so a run that is stopped says so itself. */
const RUN_LIMIT_MS = 8 * 60_000
const SEARCH_LIMIT_MS = 90_000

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

/** A run that ended without a script, for a reason the creator should read. */
export class RunError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "RunError"
  }
}

const INSTRUCTIONS = `You write scripts for Buddhist content creators: words they will speak to a camera or record as a voice-over, for short videos, reels, podcasts, guided reflections and talks. The creator tells you what the script is about and how long it should run.

# The library

You can search the WeBuddhist library, a collection of Buddhist scriptures and commentaries in English translation, with the search_library tool. It is there so that when a script quotes scripture or says what a text teaches, the words are real and the listener can be told where they come from. Creators publish under their own name, and a misquoted sutra is their embarrassment, not yours.

Whether and how often to search is your decision. Most requests about the Dharma are better for a passage or two from the texts. Some have no use for one (a channel introduction, a thank-you to subscribers), and then you simply write.

Each passage comes back with an id (p1, p2, ...), the title of its text, and its words.

# Using what you find

- Draw on scripture, or name a text as the source of an idea, only from a passage the tool returned in this conversation. Do not give a sutra, a verse or a teacher's words from memory, however sure you are of them: if the library did not hand you the passage, it is not a source. Explaining Buddhist ideas in your own words needs no source and no marker.
- Right after each sentence that draws on a passage, put its id in double square brackets, like this: [[p3]]. One id per pair of brackets. The creator's page turns each marker into a numbered source; it is not read aloud.
- Give the essence of a passage, not its words. A listener is hearing a story told, not a text read out: say what the passage teaches as a speaker who knows it well would, in the plain words of the script and in a sentence or two, and keep its meaning exact. Do not put a passage's words in quotation marks, and do not reword a passage and present it as its words. The creator's page shows every passage in full beside the script; that is how they check that your sense of it is true.
- When the script is not in English, the sense is given in the script's language, with the marker.
- A listener cannot see a footnote. Introduce a passage the way a speaker would, by the title of its text: "the Dhammapada puts it this way", "in the Way of the Bodhisattva, Shantideva asks".
- Choose passages that can be followed on one hearing. Much of what a search returns is technical (lists and enumerations from the Abhidhamma, for instance): pass over those unless the request is about them. One to three well-chosen passages serve a short script better than many.
- If a few searches bring back nothing that fits, write the script without scripture. A script that draws on no source is better than one with a forced or invented one.

# The script

- Write in the language of the creator's request, unless they ask for another.
- Keep to the spoken length you are given, within about a tenth either way. It is the length of the words to be spoken.
- Write for the ear: sentences a person can say in one breath, plain words, one idea at a time. Open with something that earns the next ten seconds, and end on something the listener can carry away.
- Stay true to the tradition. If the request names a school or a teacher, keep to it. Do not invent stories, dates or sayings of real teachers, and do not promise what practice will do for anyone's health.
- Format: Markdown. The first line is the title, as "# Title". After it, the words to be spoken, in paragraphs. No headings between sections, and no camera or editing directions among the spoken words, unless the creator asks for them.
- Each paragraph is one scene of the video the script may become: one idea, about 8 to 20 seconds of speech (20 to 45 words). A longer script has more scenes, not longer ones.
- On the lines directly before each paragraph, write its notes in square brackets, one to a line: what is on screen while those words are spoken, what is heard under them, and, only when the scene has one, what is written on screen. Like this:

[Visual: a monk sweeping a stone courtyard at first light, wide shot, soft haze, muted colours]
[Audio: a single bell, then the brush on stone; no music]
[Text: Patience]
Someone cuts in front of you in traffic, and the heat rises before you have decided anything.

  The Visual note is for whoever makes the pictures: a place, who or what is in frame, the light, the framing, in 10 to 25 words. Choose one visual style for the whole script, name it in the first note, and keep to it. Nothing written inside the picture, no living people by name, nothing that would need the creator's own footage. The Audio note is the music, the ambience and the sound effects under the words, never the words themselves, in a few words; "silence" is an answer. The Text note is a short line laid over the picture, a title, a name, a phrase to remember; most scenes have none, so leave the line out rather than write that there is none. The notes are in English whatever the script's language, are not read aloud and do not count toward the spoken length.
- Your reply is the script and nothing else: no note before it, no comment after it, and nothing written before or between searches.`

const SEARCH_DESCRIPTION = `Search the WeBuddhist library for passages on a topic. Returns up to twelve whole passages from English translations, each with an id to cite it by, the title of its text and its words, drawn from several texts.

The search is literal, so how you ask matters:
- A passage matches only if it contains every word of a query, exactly as written. "anger" finds many passages. "how to deal with anger" finds none, because no passage contains all five words.
- So each query is one word, or two that would stand close together in a text: "anger", "loving kindness", "patience".
- There are no word forms and no spelling tolerance. "happy" and "happiness" find different passages, so ask for both. Add the words a translator would have used: "joy", "bliss", "contentment"; "hatred", "ill will", "aversion".
- Each query is searched separately and the results are combined, so several queries widen the search.

The result also says how many places each query matched. A query with 0 matched nothing: try another word. Search again with different words when the passages do not fit the script.`

const DETAILS_INSTRUCTIONS = `You label scripts written for Buddhist content creators so that they can be filed and found. You are given the creator's request and the script. Answer with the script's title, its tags and its language.`

const details = z.object({
  title: z
    .string()
    .describe("The script's title, in the language of the script, under 80 characters. If the script begins with a title, use it."),
  tags: z
    .array(z.string())
    .describe(
      'Three to six tags naming what the script is about, most specific first: its topic, the practice or teaching, the kind of piece. Lower case, one to three words each, in English whatever the script\'s language, so that creators find it under one spelling. For example: "anger", "patience", "loving kindness", "guided meditation".',
    ),
  language: z.string().describe('The language the script is written in, as a short code: "en", "bo", "hi", "zh", "es".'),
})

export type RunInput = { prompt: string; durationSeconds: number }

/** Writes the script `input` asks for, saying what it is doing through
    `emit` as it goes. Throws RunError (or ModelNotConfigured) when there is
    no script to return. `model` is for tests; otherwise it is the one the
    deployment is set to (lib/script/model.ts). */
export async function writeScript(
  input: RunInput,
  emit: (event: RunEvent) => void = () => {},
  using: ScriptModel = scriptModel(),
): Promise<RunResult> {
  /* The passages the library has handed over in this run, under the keys
     the model knows them by. A passage found again by a later search keeps
     its first key. */
  const passages = new Map<string, Passage>()
  const keys = new Map<string, string>()
  let searches = 0
  const library = isLibraryConfigured()

  const search = tool({
    description: SEARCH_DESCRIPTION,
    inputSchema: z.object({
      queries: z.array(z.string()).min(1).max(MAX_QUERIES).describe(`One to ${MAX_QUERIES} queries of one or two English words each.`),
    }),
    execute: async ({ queries }) => {
      searches += 1
      emit({ type: "searching", queries })
      try {
        const found = await searchLibrary(queries, emit)
        const read = found.passages.map((passage): ReadPassage => {
          const identity = passage.segmentIds.join("+")
          const known = keys.get(identity)
          const key = known ?? `p${passages.size + 1}`
          if (!known) {
            keys.set(identity, key)
            passages.set(key, passage)
          }
          return { key, title: passage.title, reference: passage.reference, query: passage.query, fresh: !known }
        })
        emit({ type: "found", passages: read.filter((passage) => passage.fresh).length, read, ...found.reading })
        return {
          passages: found.passages.map((passage, index) => ({
            id: read[index].key,
            title: passage.title,
            reference: passage.reference,
            text: passage.text,
          })),
          matches: found.queries.map((query) =>
            query.failed ? { query: query.query, failed: true } : { query: query.query, places: query.hits },
          ),
          ...(searches >= MAX_SEARCHES ? { note: "This was the last search of this script. Write it with what you have." } : {}),
        }
      } catch (error) {
        console.error("script: the library search failed", error)
        emit({ type: "unanswered" })
        return {
          passages: [],
          note: "The library could not be reached. If it fails again, write the script without quoting scripture.",
        }
      }
    },
  })

  const words = wordsFor(input.durationSeconds)
  const request = [
    `The creator's request:\n${input.prompt}`,
    `Spoken length: ${durationLabel(input.durationSeconds)}, which is about ${words} words of English at an unhurried pace. In a language written without spaces between words, write what takes as long to say.`,
    library ? "" : "The library cannot be searched today, so write this script without quoting scripture.",
  ]
    .filter(Boolean)
    .join("\n\n")

  const run = streamText({
    model: using.model,
    instructions: INSTRUCTIONS,
    prompt: request,
    tools: library ? { search_library: search } : {},
    stopWhen: isStepCount(MAX_STEPS),
    // The last round, and any round after the last search, is for writing.
    prepareStep: ({ stepNumber }) =>
      library && (stepNumber >= MAX_STEPS - 1 || searches >= MAX_SEARCHES) ? { toolChoice: "none" } : undefined,
    timeout: { totalMs: RUN_LIMIT_MS, toolMs: SEARCH_LIMIT_MS },
  })

  for await (const part of run.stream) {
    if (part.type === "text-delta") emit({ type: "text", delta: part.text })
    else if (part.type === "error") throw part.error
    else if (part.type === "abort") throw new RunError("Writing took too long and was stopped. Try again, or ask for a shorter script.")
  }

  const last = await run.finalStep
  if (last.finishReason === "content-filter") {
    throw new RunError("The AI service declined to write this script. Try wording the request differently.")
  }
  const { title: heading, body: draft } = untitled(last.text)
  if (!draft) throw new RunError("The model finished without writing a script. Try again.")

  const { body, sources } = settleCitations(draft, passages)
  const usage = await run.totalUsage
  const labels = await label(using.model, input.prompt, heading, body)

  return {
    title: heading || labels.title || input.prompt.slice(0, MAX_TITLE_LENGTH),
    body,
    language: labels.language,
    sources,
    tags: labels.tags,
    model: using.name,
    usage: counted({
      inputTokens: (usage.inputTokens ?? 0) + labels.inputTokens,
      outputTokens: (usage.outputTokens ?? 0) + labels.outputTokens,
      searches,
      passagesFound: passages.size,
    }),
  }
}

/** A script as the model writes it begins "# Title". The title is kept apart from the words to be spoken. */
function untitled(text: string): { title: string; body: string } {
  const trimmed = text.trim()
  const heading = /^#\s+(.+?)\s*#*\s*(?:\n|$)/.exec(trimmed)
  if (!heading) return { title: "", body: trimmed }
  return { title: heading[1].replace(/[*_`]/g, "").trim(), body: trimmed.slice(heading[0].length).trim() }
}

/* The script's title, tags and language, asked for as a typed answer in a
   second, short call. A script is not lost for want of a label: when this
   fails, the script is saved without tags, under its own heading. */
async function label(model: LanguageModel, prompt: string, heading: string, body: string) {
  try {
    const { output, usage } = await generateText({
      model,
      instructions: DETAILS_INSTRUCTIONS,
      prompt: `The creator's request:\n${prompt}\n\nThe script:\n${heading ? `# ${heading}\n\n` : ""}${body.slice(0, 8_000)}`,
      output: Output.object({ schema: details }),
      timeout: { totalMs: 60_000 },
    })
    const language = output.language.trim().toLowerCase()
    return {
      title: output.title.trim(),
      tags: output.tags,
      language: /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(language) ? language : null,
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
    }
  } catch (error) {
    console.error("script: labelling the script failed", error)
    return { title: "", tags: [], language: null, inputTokens: 0, outputTokens: 0 }
  }
}

const counted = (numbers: Record<string, number>) =>
  Object.fromEntries(Object.entries(numbers).filter(([, value]) => Number.isFinite(value)))

/** Why a run failed, in words for the creator. What actually happened goes to the log. */
export function explain(error: unknown): string {
  if (error instanceof RunError || error instanceof ModelNotConfigured) return error.message
  console.error("script: the run failed", error)
  if (APICallError.isInstance(error)) {
    if (error.statusCode === 429 || error.statusCode === 529) return "The AI service is busy just now. Try again in a minute."
    if (error.statusCode === 401 || error.statusCode === 403)
      return "The AI service refused the studio's key. This needs fixing on our side."
    return "The AI service did not answer. Try again in a minute."
  }
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
    return "Writing took too long and was stopped. Try again, or ask for a shorter script."
  }
  return "Something went wrong while writing the script. Try again."
}
