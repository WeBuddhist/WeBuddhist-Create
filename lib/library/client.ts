import "server-only"
import { AsyncLocalStorage } from "node:async_hooks"
import { z } from "zod"

/* The WeBuddhist library's API (OpenPecha API v2), as the studio uses it:
   to find passages and to say where each one comes from. This is the only
   file that calls it.

   The studio only ever reads. The same API has routes that create, change
   and delete texts, under the same key header, so the one way out of this
   file is `get`: there is no method to pass and no body to send.

   What the search can and cannot do is in docs/script-research.md;
   lib/library/search.ts is built around it. */

const BASE_URL = "https://library-prod.webuddhist.com"

/** One search has taken ten seconds; most answer in under one. */
const TIMEOUT_MS = 15_000

export function isLibraryConfigured() {
  return !!process.env.LIBRARY_API_KEY
}

export class LibraryNotConfigured extends Error {
  constructor() {
    super("The library is not set up on this deployment (LIBRARY_API_KEY in .env.example).")
    this.name = "LibraryNotConfigured"
  }
}

/** The library could not be reached, or answered with something other than
    what was asked for. `status` is its HTTP status, when it gave one. */
export class LibraryError extends Error {
  status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = "LibraryError"
    this.status = status
  }
}

/* Whoever is counting the requests made on their behalf. A search of the
   library is many requests (lib/library/search.ts), and the page that
   shows a search says how many (components/script/script-chat.tsx). Only
   that a request was sent is told, never where to: the library's address
   and routes stay on the server. */
const watching = new AsyncLocalStorage<() => void>()

/** Runs `work`, calling `onRequest` for each request it sends to the
    library. A text or edition that is remembered is not asked for again,
    so nothing is told of it. */
export function watchLibrary<T>(onRequest: () => void, work: () => Promise<T>): Promise<T> {
  return watching.run(onRequest, work)
}

/** `route` is the path, with "{id}" where `id` goes. */
async function get<T>(
  route: string,
  shape: z.ZodType<T>,
  { id = "", params = {} }: { id?: string; params?: Record<string, string> } = {},
): Promise<T> {
  const key = process.env.LIBRARY_API_KEY
  if (!key) throw new LibraryNotConfigured()
  const url = new URL(route.replace("{id}", encodeURIComponent(id)), BASE_URL)
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)
  watching.getStore()?.()

  let response: Response
  try {
    response = await fetch(url, { headers: { "X-API-Key": key, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch (cause) {
    throw new LibraryError(`Could not reach the library (${cause instanceof Error ? cause.message : String(cause)}).`)
  }
  if (!response.ok) throw new LibraryError(`The library answered ${response.status} for ${url.pathname}.`, response.status)

  const body = shape.safeParse(await response.json().catch(() => undefined))
  if (!body.success) throw new LibraryError(`The library's answer for ${url.pathname} was not in the expected form.`)
  return body.data
}

/* A place where the searched words occur. `segmentIds` are the segments
   (a verse, a paragraph) the 200 or so characters of `context` run across,
   in reading order; `score` only ranks hits of the same search. */
export type SearchHit = {
  textId: string
  editionId: string
  segmentIds: string[]
  context: string
  score: number
}

const hits = z.array(
  z.object({
    text_id: z.string(),
    edition_id: z.string(),
    segment_ids: z.array(z.string()),
    context: z.string(),
    score: z.number(),
  }),
)

/** The most hits one search may ask for. */
export const MAX_SEARCH_LIMIT = 100

/** Places where every word of `query` occurs, best first. Every word must
    be there as written: no word forms, no spelling tolerance, and a word
    like "to" counts. An unmatched query is an empty list, not an error. */
export async function searchContent(query: string, limit = 10): Promise<SearchHit[]> {
  const found = await get("/v2/content-search", hits, {
    params: { query, search_type: "similar", limit: String(Math.min(Math.max(1, limit), MAX_SEARCH_LIMIT)) },
  })
  return found
    .filter((hit) => hit.segment_ids.length > 0)
    .map((hit) => ({
      textId: hit.text_id,
      editionId: hit.edition_id,
      segmentIds: hit.segment_ids,
      context: hit.context,
      score: hit.score,
    }))
}

export type LibraryText = {
  id: string
  /** In English when the library has it so, otherwise as it has it. */
  title: string
  /** The language the text itself is in: "en", "bo", "sa" and so on. */
  language: string
}

const text = z.object({
  id: z.string(),
  title: z.record(z.string(), z.string()),
  language: z.string(),
})

export type LibraryEdition = {
  id: string
  /** Where the edition was taken from, often a link (84000's page for the translation). */
  source: string | null
}

const edition = z.object({ id: z.string(), source: z.string().nullish() })

export type LibrarySegment = {
  id: string
  /** The segment's number within its text, e.g. "1-86". */
  reference: string | null
  /** Where each of its lines starts and ends, counted in characters from the start of the edition. */
  lines: { start: number; end: number }[]
}

const segment = z.object({
  id: z.string(),
  reference: z.string().nullish(),
  lines: z.array(z.object({ start: z.number(), end: z.number() })).nullish(),
})

/* A text's title and an edition's source do not change from one minute to
   the next, and the same few texts answer most searches, so both are kept
   for the life of the process. The promise is what is kept, so two lookups
   of the same text at the same moment are one request; a failed one is
   forgotten and asked again next time. */
const MAX_KEPT = 2_000

function remembered<T>(load: (id: string) => Promise<T>) {
  const kept = new Map<string, Promise<T>>()
  const lookup = (id: string) => {
    const known = kept.get(id)
    if (known) return known
    const asked = load(id)
    kept.set(id, asked)
    asked.catch(() => kept.delete(id))
    // A Map hands back its keys oldest first.
    if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value!)
    return asked
  }
  return Object.assign(lookup, { forget: () => kept.clear() })
}

export const getText = remembered(async (id: string): Promise<LibraryText> => {
  const found = await get("/v2/texts/{id}", text, { id })
  const title = found.title.en ?? Object.values(found.title)[0]
  if (!title) throw new LibraryError(`The library has no title for text ${id}.`)
  return { id: found.id, title, language: found.language }
})

export const getEdition = remembered(async (id: string): Promise<LibraryEdition> => {
  const found = await get("/v2/editions/{id}", edition, { id })
  return { id: found.id, source: found.source ?? null }
})

export async function getSegment(id: string): Promise<LibrarySegment> {
  const found = await get("/v2/segments/{id}", segment, { id })
  return { id: found.id, reference: found.reference ?? null, lines: found.lines ?? [] }
}

/** A segment's words, with nothing between one line and the next: see `lines` on the segment. */
export function getSegmentContent(id: string): Promise<string> {
  return get("/v2/segments/{id}/content", z.string(), { id })
}

/** For tests: drop what has been remembered about texts and editions. */
export function resetLibrary() {
  getText.forget()
  getEdition.forget()
}
