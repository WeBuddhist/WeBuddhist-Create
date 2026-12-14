/* What a script is, in the parts the browser and the server both need:
   the lengths a creator can ask for, how a citation is written into the
   text, and what a tag may be. Safe to import in the browser. */

/** The lengths on the slider, in seconds of speaking. */
export const DURATIONS = [30, 60, 120, 180, 300, 480, 600, 900] as const
export const DEFAULT_DURATION = 120

/** An unhurried speaking pace, for English and languages written like it. */
export const WORDS_PER_MINUTE = 140

export const isDuration = (seconds: number): boolean => (DURATIONS as readonly number[]).includes(seconds)

/** About how many words fill `seconds` of speaking, to the nearest ten. */
export const wordsFor = (seconds: number) => Math.round((seconds * WORDS_PER_MINUTE) / 600) * 10

/** "30 sec", "5 min", "1 min 30 sec". */
export function durationLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return [minutes ? `${minutes} min` : "", rest || !minutes ? `${rest} sec` : ""].filter(Boolean).join(" ")
}

export const MAX_PROMPT_LENGTH = 2_000
export const MAX_TITLE_LENGTH = 150
export const MAX_BODY_LENGTH = 40_000
/** How many scripts one creator may have written in any 24 hours. */
export const MAX_RUNS_PER_DAY = 30
/** A run that has not finished after this long was cut off (a deploy, a crash) and counts as failed. */
export const RUN_TIMEOUT_MS = 10 * 60_000

/* A passage of the library that a script draws on, as it was when the
   script was written. The script keeps its own copy, so it reads the same
   whatever later happens to the library. */
export type ScriptSource = {
  /** The name it goes by in the script's text: "p1", "p2". */
  key: string
  /** The title of the text it is from. */
  title: string
  /** Its number within the text, e.g. "1-86". */
  reference: string | null
  /** The passage's words. */
  text: string
  /** Where the library's edition came from, when it gives a link. */
  url: string | null
  textId: string
  editionId: string
  segmentIds: string[]
}

/* In a script's text a passage is cited by its key in double brackets,
   `[[p3]]`, right after the words that draw on it. The page shows a small
   number in its place and lists the passages underneath. */
const MARKER = /\[\[(p\d+)\]\]/g

/** The keys cited in `body`, each once, in the order they first appear. */
export function citedKeys(body: string): string[] {
  return [...new Set([...body.matchAll(MARKER)].map(([, key]) => key))]
}

/** `body` without its citation marks, as it would be read aloud. */
export function withoutMarkers(body: string): string {
  return body
    .replace(/[ \t]*\[\[p\d+\]\]/g, "")
    .replace(/[ \t]+$/gm, "")
    .trim()
}

/** `body` as plain words, for pasting into a teleprompter or a caption: no marks, and none of Markdown's signs. */
export function plainText(body: string): string {
  return withoutMarkers(body)
    .replace(/^[ \t]*(#{1,6}|>)[ \t]*/gm, "")
    .replace(/^[ \t]*([-*_])([ \t]*\1){2,}[ \t]*$/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/g, "$1")
    .replace(/(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** `body` keeping only the marks `keep` allows. */
export function keepMarkers(body: string, keep: (key: string) => boolean): string {
  return body.replace(/[ \t]*\[\[(p\d+)\]\]/g, (mark, key: string) => (keep(key) ? mark : ""))
}

/* How long a script takes to say. Words are counted where the writing
   puts spaces between them. Where it does not (Tibetan, Chinese, Japanese,
   Thai) a count of "words" would mean nothing, and the answer is null. */
export function countWords(body: string): number | null {
  const plain = withoutMarkers(body).replace(/[#*_>`~\[\]()]/g, " ")
  const words = plain.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word))
  if (words.length === 0) return 0
  const letters = words.reduce((sum, word) => sum + Array.from(word).length, 0)
  return letters / words.length > 12 ? null : words.length
}

/** The seconds it takes to say `words` words. */
export const spokenSeconds = (words: number) => Math.round((words / WORDS_PER_MINUTE) * 60)

export const MAX_TAGS = 8
export const MAX_TAG_LENGTH = 30

/* A tag is what a shared script is found by: lower case, no "#", single
   spaces, in any script. The same tag twice is one tag. */
export function tidyTags(tags: string[]): string[] {
  const tidy = tags
    .map((tag) =>
      Array.from(
        tag
          .normalize("NFC")
          .toLowerCase()
          .replace(/[,\s]+/g, " ")
          .trim()
          .replace(/^#+\s*/, ""),
      )
        .slice(0, MAX_TAG_LENGTH)
        .join("")
        .trim(),
    )
    .filter(Boolean)
  return [...new Set(tidy)].slice(0, MAX_TAGS)
}

/* How a script uses a passage it cites, as far as the words can show:
   "verbatim" when every quotation that leads up to the passage's mark is
   in the passage word for word, "differs" when one is not, "none" when
   the passage is drawn on without being quoted. Shown beside each source,
   so a creator sees which quotations to read against the passage before
   publishing them. Capitals, punctuation and line breaks do not count; a
   quotation cut with "…" is checked piece by piece. */
export type QuoteCheck = "verbatim" | "differs" | "none"

const QUOTATION = /["“]([^"“”]{12,})["”]/g
const wordsOnly = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

export function quoteCheck(body: string, source: Pick<ScriptSource, "key" | "text">): QuoteCheck {
  const passage = ` ${wordsOnly(source.text)} `
  let quoted = false
  for (const paragraph of body.split(/\n\s*\n/)) {
    // The words that lead up to each mark: from the mark before it, or from the start of the paragraph.
    let from = 0
    for (const mark of paragraph.matchAll(MARKER)) {
      const stretch = paragraph.slice(from, mark.index)
      from = mark.index + mark[0].length
      if (mark[1] !== source.key) continue
      for (const [, quotation] of stretch.matchAll(QUOTATION)) {
        quoted = true
        const pieces = quotation
          .split(/\.{3,}|…|\[[^\]]*\]/)
          .map(wordsOnly)
          .filter(Boolean)
        if (!pieces.every((piece) => passage.includes(` ${piece} `))) return "differs"
      }
    }
  }
  return quoted ? "verbatim" : "none"
}
