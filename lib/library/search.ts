import "server-only"

import {
  getEdition,
  getSegment,
  getSegmentContent,
  getText,
  isLibraryConfigured,
  LibraryError,
  LibraryNotConfigured,
  searchContent,
  watchLibrary,
  type SearchHit,
} from "@/lib/library/client"

/* Finding passages in the library for a handful of keywords.

   The library's search is a strict one: a place matches only if every
   word of the query is there, exactly as written. "how to deal with anger"
   finds nothing and "anger" finds plenty; "happy" and "happiness" find
   different texts; there is no OR. So the caller sends several short
   queries (a word or two each, with other word forms and near words), and
   this file does what the search does not: it asks each one, puts the
   answers together, and returns a short list that draws on every query
   and on more than one text, each passage whole and with its title.

   That is three stages, and many requests: the queries are asked, passages
   are chosen from the places they matched, and each passage is read. A
   caller that wants to show the search going is told as each stage ends,
   with what it cost.

   The measurements behind the numbers below are in docs/script-research.md. */

export { isLibraryConfigured }

/** A passage of a text, ready to be read and quoted. */
export type Passage = {
  /** The segments it is made of, in reading order. With `textId`, what it is in the library. */
  segmentIds: string[]
  textId: string
  editionId: string
  /** The title of the text it is from. */
  title: string
  /** Its first segment's number within the text, e.g. "1-86". */
  reference: string | null
  /** Its words, one line of the text per line. A passage too long to hand
      over whole is cut to the lines around the searched words, and says
      where with "[…]". */
  text: string
  /** The query that found it. */
  query: string
}

/** What became of one query. `failed`: the library did not answer it, which is not the same as finding nothing. */
export type QueryOutcome = { query: string; hits: number; failed?: true }

/** What a stage of a search cost: how many requests it sent to the library, and how long it took. */
export type Cost = { requests: number; ms: number }

/** A stage of a search that has ended, before the last. */
export type SearchStage =
  /** The library's search has answered each query. */
  | ({ type: "matched"; queries: QueryOutcome[] } & Cost)
  /** From the places matched, this many passages were chosen to be read, from this many texts. */
  | ({ type: "chosen"; passages: number; texts: number } & Cost)

/** `reading` is what the last stage cost: reading the chosen passages whole. */
export type LibrarySearch = { passages: Passage[]; queries: QueryOutcome[]; reading: Cost }

export const MAX_QUERIES = 6
/** One search for "happiness" gave 32 of its first 100 hits to a single text: enough are asked for to get past that. */
const HITS_PER_QUERY = 30
const MAX_PER_TEXT = 3
const MAX_PASSAGES = 12
/** A segment is usually a verse of a few hundred characters; one in twenty-four measured ran to 3,600. */
const MAX_PASSAGE_CHARS = 1_800
/** The texts whose words can be quoted as they stand. */
const LANGUAGE = "en"
/** How many passages are read at once. Each is up to seven requests: its text, and the words and line breaks of up to three segments. */
const AT_ONCE = 4

type Candidate = SearchHit & { query: string }

/** Passages for `queries`, the best of each query first. `report` is told
    as each stage before the last ends. Throws when the library is not set
    up or answered none of the queries. */
export async function searchLibrary(queries: string[], report: (stage: SearchStage) => void = () => {}): Promise<LibrarySearch> {
  if (!isLibraryConfigured()) throw new LibraryNotConfigured()
  const asked = tidy(queries)
  if (asked.length === 0) return { passages: [], queries: [], reading: { requests: 0, ms: 0 } }

  const [answers, asking] = await costed(() => Promise.allSettled(asked.map((query) => searchContent(query, HITS_PER_QUERY))))
  const outcomes: QueryOutcome[] = answers.map((answer, index) =>
    answer.status === "fulfilled" ? { query: asked[index], hits: answer.value.length } : { query: asked[index], hits: 0, failed: true },
  )
  report({ type: "matched", queries: outcomes, ...asking })
  if (outcomes.every((outcome) => outcome.failed)) {
    const first = answers.find((answer) => answer.status === "rejected")?.reason
    throw first instanceof Error ? first : new LibraryError("The library could not be searched.")
  }

  const found = answers.map((answer, index) =>
    answer.status === "fulfilled" ? answer.value.map((hit) => ({ ...hit, query: asked[index] })) : [],
  )
  const [chosen, choosing] = await costed(() => choose(inTurn(found)))
  report({ type: "chosen", passages: chosen.length, texts: new Set(chosen.map((candidate) => candidate.textId)).size, ...choosing })
  const [passages, reading] = await costed(() => settled(chosen, AT_ONCE, read))
  return { passages: passages.filter((passage) => passage !== null), queries: outcomes, reading }
}

/** What `work` came to, and what it cost. */
async function costed<T>(work: () => Promise<T>): Promise<[T, Cost]> {
  let requests = 0
  const began = performance.now()
  const value = await watchLibrary(() => {
    requests++
  }, work)
  return [value, { requests, ms: Math.round(performance.now() - began) }]
}

/** Where the library's edition of a passage came from, when it gives a
    link (84000's page for a translation, say). Null when it gives none, or
    could not be asked: a script is not held up for a link. */
export async function sourceLink(editionId: string): Promise<string | null> {
  try {
    const { source } = await getEdition(editionId)
    return source && /^https?:\/\/\S+$/i.test(source.trim()) ? source.trim() : null
  } catch {
    return null
  }
}

/** Trimmed, without repeats (the search ignores case), and no more than the tool allows. */
function tidy(queries: string[]): string[] {
  const seen = new Set<string>()
  const kept: string[] = []
  for (const raw of queries) {
    const query = raw.trim().replace(/\s+/g, " ")
    const key = query.toLowerCase()
    if (!query || seen.has(key)) continue
    seen.add(key)
    kept.push(query)
  }
  return kept.slice(0, MAX_QUERIES)
}

/* A score ranks the hits of one search and means nothing next to another
   search's, since a rare word scores higher than a common one. So the lists
   are dealt out in turn: every query's best hit, then every query's second. */
function inTurn(lists: Candidate[][]): Candidate[] {
  const dealt: Candidate[] = []
  const longest = Math.max(0, ...lists.map((list) => list.length))
  for (let rank = 0; rank < longest; rank++) {
    for (const list of lists) if (list[rank]) dealt.push(list[rank])
  }
  return dealt
}

/* The first MAX_PASSAGES candidates that are from a text in English, do not
   repeat a segment already taken, and do not give one text more than its
   share. Which language a text is in takes a request to find out, so the
   candidates are looked up a batch at a time and no further than needed. */
async function choose(candidates: Candidate[]): Promise<Candidate[]> {
  const chosen: Candidate[] = []
  const perText = new Map<string, number>()
  const taken = new Set<string>()
  const batch = MAX_PASSAGES * 2

  for (let from = 0; from < candidates.length && chosen.length < MAX_PASSAGES; from += batch) {
    const some = candidates.slice(from, from + batch)
    // A text the library will not describe cannot be named as a source, so its hits are passed over.
    const texts = await Promise.all(some.map((candidate) => getText(candidate.textId).catch(() => null)))
    some.forEach((candidate, index) => {
      if (chosen.length >= MAX_PASSAGES) return
      if (texts[index]?.language !== LANGUAGE) return
      if ((perText.get(candidate.textId) ?? 0) >= MAX_PER_TEXT) return
      if (candidate.segmentIds.some((id) => taken.has(id))) return
      for (const id of candidate.segmentIds) taken.add(id)
      perText.set(candidate.textId, (perText.get(candidate.textId) ?? 0) + 1)
      chosen.push(candidate)
    })
  }
  return chosen
}

/** The whole passage a candidate points into, or null when the library would not give all of it. */
async function read(candidate: Candidate): Promise<Passage | null> {
  try {
    const [text, segments] = await Promise.all([
      getText(candidate.textId),
      Promise.all(
        candidate.segmentIds.map(async (id) => {
          const [words, segment] = await Promise.all([getSegmentContent(id), getSegment(id)])
          return { reference: segment.reference, lines: splitLines(words, segment.lines) }
        }),
      ),
    ])
    const lines = segments.flatMap((segment) => segment.lines)
    if (lines.length === 0) return null
    return {
      segmentIds: candidate.segmentIds,
      textId: candidate.textId,
      editionId: candidate.editionId,
      title: text.title,
      reference: segments[0].reference,
      text: excerpt(lines, candidate.context),
      query: candidate.query,
    }
  } catch {
    return null
  }
}

/* A segment's words arrive with nothing between one line of verse and the
   next ("…through the meetingOf the grinding stick…"). The segment says
   where each line starts and ends, counted in characters from the start of
   the edition, so the breaks can be put back. When those numbers do not add
   up to the words in hand, the words are left as they came. */
export function splitLines(words: string, spans: { start: number; end: number }[]): string[] {
  const whole = words.trim() ? [words.trim()] : []
  if (spans.length < 2) return whole
  const characters = Array.from(words)
  const origin = spans[0].start
  const joined = spans.every((span, index) => span.end >= span.start && (index === 0 || span.start === spans[index - 1].end))
  if (!joined || spans[spans.length - 1].end - origin !== characters.length) return whole
  return spans
    .map((span) =>
      characters
        .slice(span.start - origin, span.end - origin)
        .join("")
        .trim(),
    )
    .filter((line) => line !== "")
}

const CUT = "[…]"

/* The passage as text. One that is too long is cut to whole lines around
   the place the search matched (`context` is the couple of hundred
   characters the search showed), growing outwards from there, and a cut
   end is marked. A single line longer than the limit is given whole: half
   a sentence is worse than a long one. */
export function excerpt(lines: string[], context: string): string {
  const total = lines.reduce((sum, line) => sum + line.length + 1, 0)
  if (total <= MAX_PASSAGE_CHARS) return lines.join("\n")

  let first = lineOf(lines, context)
  let last = first
  let size = lines[first].length
  for (;;) {
    const before = first > 0 ? lines[first - 1].length + 1 : Infinity
    const after = last < lines.length - 1 ? lines[last + 1].length + 1 : Infinity
    // Reading on comes before reading back.
    if (size + after <= MAX_PASSAGE_CHARS) {
      last++
      size += after
    } else if (size + before <= MAX_PASSAGE_CHARS) {
      first--
      size += before
    } else break
  }
  return [...(first > 0 ? [CUT] : []), ...lines.slice(first, last + 1), ...(last < lines.length - 1 ? [CUT] : [])].join("\n")
}

/** The line the middle of the search's `context` falls in, which is where
    the searched words are; the first line when the context cannot be placed. */
function lineOf(lines: string[], context: string): number {
  // The context was cut from the same unbroken characters the lines were, so spaces are left out of the comparison.
  const squeeze = (value: string) => value.replace(/\s+/g, "")
  const shown = squeeze(context)
  const at = squeeze(lines.join("")).indexOf(shown.slice(0, 60))
  if (at < 0) return 0
  const middle = at + Math.floor(shown.length / 2)
  let seen = 0
  for (let index = 0; index < lines.length; index++) {
    seen += squeeze(lines[index]).length
    if (middle < seen) return index
  }
  return lines.length - 1
}

/** `work` over `items`, at most `width` at a time, results in the order of the items. */
async function settled<T, R>(items: T[], width: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const lane = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await work(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, lane))
  return results
}
