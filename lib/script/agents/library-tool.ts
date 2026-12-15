import "server-only"
import { tool } from "ai"
import { z } from "zod"

import { MAX_QUERIES, searchLibrary, type Passage } from "@/lib/library/search"
import { MAX_SEARCHES, type ReadPassage, type RunEvent } from "@/lib/script/agents/run"
import type { ScriptSource } from "@/lib/script/rules"

/* The one tool the story and script agents share: a search of the
   WeBuddhist library. What it returns is kept on a shelf, under the keys
   the model knows the passages by (p1, p2, ...), so that after the model
   has written, its marks can be checked against what the library did
   return (lib/script/citations.ts). A passage found again by a later
   search keeps its first key.

   The shelf outlives one agent: the passages the story agent read while
   planning are handed to the script agent under the same keys, so the
   script can draw on them without searching again. */

export type Shelf = {
  passages: Map<string, Passage>
  /** A passage's identity in the library (its segments) → its key. */
  keys: Map<string, string>
  searches: number
}

const identity = (passage: Pick<Passage, "segmentIds">) => passage.segmentIds.join("+")

/** An empty shelf, or one holding `known` passages under their keys. */
export function openShelf(known: ScriptSource[] = []): Shelf {
  const shelf: Shelf = { passages: new Map(), keys: new Map(), searches: 0 }
  for (const source of known) {
    const { key, ...passage } = source
    shelf.passages.set(key, { ...passage, query: "" })
    shelf.keys.set(identity(source), key)
  }
  return shelf
}

/** Everything on the shelf, as sources a script row can keep. */
export function sourcesOf(shelf: Shelf): ScriptSource[] {
  return [...shelf.passages].map(([key, passage]) => ({
    key,
    title: passage.title,
    reference: passage.reference,
    text: passage.text,
    textId: passage.textId,
    editionId: passage.editionId,
    segmentIds: passage.segmentIds,
  }))
}

/** The passages on the shelf as the model is told them, for an agent that starts with passages another agent found. */
export function shelfAsText(shelf: Shelf): string {
  return [...shelf.passages]
    .map(([key, passage]) => `[${key}] ${passage.title}${passage.reference ? `, ${passage.reference}` : ""}\n${passage.text}`)
    .join("\n\n")
}

export const SEARCH_DESCRIPTION = `Search the WeBuddhist library for passages on a topic. Returns up to twelve whole passages from English translations, each with an id to cite it by, the title of its text and its words, drawn from several texts.

The search is literal, so how you ask matters:
- A passage matches only if it contains every word of a query, exactly as written. "anger" finds many passages. "how to deal with anger" finds none, because no passage contains all five words.
- So each query is one word, or two that would stand close together in a text: "anger", "loving kindness", "patience".
- There are no word forms and no spelling tolerance. "happy" and "happiness" find different passages, so ask for both. Add the words a translator would have used: "joy", "bliss", "contentment"; "hatred", "ill will", "aversion".
- Each query is searched separately and the results are combined, so several queries widen the search.

The result also says how many places each query matched. A query with 0 matched nothing: try another word. Search again with different words when the passages do not fit.`

/** What the library is for, told to every agent that may search it. */
export const LIBRARY_INSTRUCTIONS = `You can search the WeBuddhist library, a collection of Buddhist scriptures and commentaries in English translation, with the search_library tool. It is there so that when a story draws on scripture or says what a text teaches, the words are real and the listener can be told where they come from. Creators publish under their own name, and a misquoted sutra is their embarrassment, not yours.

Each passage comes back with an id (p1, p2, ...), the title of its text, and its words. Draw on a text only from a passage the tool returned: do not give a sutra, a verse or a teacher's words from memory, however sure you are of them. Explaining Buddhist ideas in your own words needs no source.`

/** The search tool, writing onto `shelf` and telling `emit` what it does. */
export function libraryTool(shelf: Shelf, emit: (event: RunEvent) => void, last = "Write with what you have.") {
  return tool({
    description: SEARCH_DESCRIPTION,
    inputSchema: z.object({
      queries: z.array(z.string()).min(1).max(MAX_QUERIES).describe(`One to ${MAX_QUERIES} queries of one or two English words each.`),
    }),
    execute: async ({ queries }) => {
      shelf.searches += 1
      emit({ type: "searching", queries })
      try {
        const found = await searchLibrary(queries, emit)
        const read = found.passages.map((passage): ReadPassage => {
          const known = shelf.keys.get(identity(passage))
          const key = known ?? `p${shelf.passages.size + 1}`
          if (!known) {
            shelf.keys.set(identity(passage), key)
            shelf.passages.set(key, passage)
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
          ...(shelf.searches >= MAX_SEARCHES ? { note: `This was the last search of this run. ${last}` } : {}),
        }
      } catch (error) {
        console.error("script: the library search failed", error)
        emit({ type: "unanswered" })
        return {
          passages: [],
          note: "The library could not be reached. If it fails again, go on without scripture.",
        }
      }
    },
  })
}
