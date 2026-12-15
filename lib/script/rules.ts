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
  /** What it is in the library: its text, the edition of it that was read, and its segments in reading order. */
  textId: string
  editionId: string
  segmentIds: string[]
}

/** The passage in the reader on WeBuddhist (webuddhist.com), opened at its first
    segment. The reader calls an edition's id `text_id`. A link made from
    the ids, so a script written before this link was shown has it too. */
export function readerLink(source: Pick<ScriptSource, "editionId" | "segmentIds">): string {
  const link = new URL("https://webuddhist.com/chapter")
  link.searchParams.set("text_id", source.editionId)
  if (source.segmentIds[0]) link.searchParams.set("segment_id", source.segmentIds[0])
  return link.href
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

/* A scene is a paragraph of the script with notes of what goes with it
   while it is spoken, each a line of its own directly before the
   paragraph, in any order:

     [Visual: a monk sweeping a stone courtyard at dawn, wide shot]
     [Audio: a single bell, then wind in the trees]
     [Text: Patience]

   Visual is what is on screen; Audio is the music and sound under the
   words (the words themselves are the paragraph); Text is anything
   written on screen, and most scenes have none. The notes are for
   whoever makes the video, not read aloud, and they live in the body
   with the words, so one text is edited, shared and copied. The pattern
   is what script-to-video tools do: the script stays spoken prose, a
   scene is a paragraph, the direction sits beside it, and the time each
   scene takes comes from its words (docs/script-research.md). */
const CUE = /^[ \t]*\[(visual|audio|text):[ \t]*([^\]\n]*?)[ \t]*\][ \t]*$/gim

export type CueKind = "visual" | "audio" | "text"

/** `body` with every cue line on a block of its own, so blocks are either a cue or spoken text. */
const cuesApart = (body: string) => body.replace(CUE, (line) => `\n\n${line.trim()}\n\n`)

/** The cue a block is, or null when it is spoken text. */
function cueOf(block: string): { kind: CueKind; note: string } | null {
  const match = new RegExp(CUE.source, "i").exec(block)
  return match ? { kind: match[1].toLowerCase() as CueKind, note: match[2] } : null
}

/** `body` without its visual cues: the words to be spoken, with their marks. */
export function withoutCues(body: string): string {
  return cuesApart(body)
    .split(/\n\s*\n/)
    .filter((block) => block.trim() && cueOf(block.trim()) === null)
    .join("\n\n")
    .trim()
}

/** A paragraph of the script as a video tool would take it. */
export type Scene = {
  /** Its place in the script, from 1. */
  index: number
  /** What is on screen while it is spoken, from its Visual cue. Null when the paragraph has none. */
  visual: string | null
  /** The music and sound under the words, from its Audio cue. Null when it has none. */
  audio: string | null
  /** What is written on screen, from its Text cue. Null when nothing is. */
  text: string | null
  /** The words spoken, as Markdown with their marks. */
  narration: string
  /** How many words, how long they take to say, and when they begin and end, counting from the script's start. Null for writing without spaces (countWords). */
  words: number | null
  seconds: number | null
  startSeconds: number | null
  endSeconds: number | null
}

type Cues = Record<CueKind, string | null>
const noCues = (): Cues => ({ visual: null, audio: null, text: null })

/** The scenes of `body`, one per paragraph, in order. A cue belongs to the
    paragraph after it, whatever order the cues come in; a cue followed by
    nothing is dropped. A heading or a rule is carried into the paragraph
    after it (or the one before, at the end), since it is not a scene of
    its own. */
export function scenes(body: string): Scene[] {
  const found: (Cues & { narration: string })[] = []
  let cues = noCues()
  let carried: string[] = []
  for (const raw of cuesApart(body).split(/\n\s*\n/)) {
    const block = raw.trim()
    if (!block) continue
    const cue = cueOf(block)
    if (cue !== null) {
      cues[cue.kind] = cue.note || null
      continue
    }
    if (/^#{1,6}\s/.test(block) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(block)) {
      carried.push(block)
      continue
    }
    found.push({ ...cues, narration: [...carried, block].join("\n\n") })
    cues = noCues()
    carried = []
  }
  if (carried.length > 0 && found.length > 0) {
    const last = found[found.length - 1]
    last.narration = [last.narration, ...carried].join("\n\n")
  }

  const timed = countWords(body) !== null
  let start = 0
  return found.map((scene, index) => {
    const words = timed ? (countWords(scene.narration) ?? 0) : null
    const seconds = words === null ? null : spokenSeconds(words)
    const startSeconds = timed ? start : null
    start += seconds ?? 0
    const endSeconds = timed ? start : null
    return { index: index + 1, ...scene, words, seconds, startSeconds, endSeconds }
  })
}

/** "0:00", "1:14", "12:05". */
export function timeLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(Math.round(seconds % 60)).padStart(2, "0")}`
}

/** The scenes as a table of tab-separated plain text, one line each, for
    pasting into a spreadsheet or a video tool: scene, start, end, visual,
    audio, text on screen, the words. The times are blank where they are
    not known. */
export function scenesAsText(title: string, list: Scene[]): string {
  const rows = list.map((scene) =>
    [
      scene.index,
      scene.startSeconds === null ? "" : timeLabel(scene.startSeconds),
      scene.endSeconds === null ? "" : timeLabel(scene.endSeconds),
      scene.visual ?? "",
      scene.audio ?? "",
      scene.text ?? "",
      plainText(scene.narration).replace(/\s+/g, " "),
    ].join("\t"),
  )
  return [title, "", ["Scene", "Start", "End", "Visual", "Audio", "Text", "Words"].join("\t"), ...rows].join("\n")
}

/** `body` as plain words, for pasting into a teleprompter or a caption: no cues, no marks, and none of Markdown's signs. */
export function plainText(body: string): string {
  return withoutMarkers(withoutCues(body))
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
   Thai) a count of "words" would mean nothing, and the answer is null.
   Visual cues are not spoken and are not counted. */
export function countWords(body: string): number | null {
  const plain = withoutMarkers(withoutCues(body)).replace(/[#*_>`~\[\]()]/g, " ")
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
