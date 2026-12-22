import { MAX_CAPTION_LENGTH, textOf, type CaptionEdits, type Sentence, type ShownCue, type Word } from "@/lib/clipper/rules"

/* Captions, from the same timed words the clips are cut from.

   A talk's sentences are too long to read at a glance, so each is split
   into cues: a few words that show together while they are said. The
   split is made a sentence at a time and never across two, so a cue is
   the same whichever clip it falls in and wherever that clip's ends are
   moved. That is what lets a creator's correction be kept by the place of
   the cue's first word (`key`) and still be there after the clip changes.

   Nothing here draws. `layout` says how a cue's words fall into lines for
   whoever does (lib/clipper/make.ts on the made clip, the page over the
   player), given a way to measure them. */

/** A few words that show together: where its first word is in the talk, when it is said, what it says. */
export type Cue = { key: number; start: number; end: number; text: string }

/** The most a cue holds, in letters of ordinary width: two short lines on an upright clip. */
export const MAX_CUE_WIDTH = 42
/** A pause this long ends a cue: the words after it belong to another breath. */
const CUE_PAUSE_MS = 700
/** No cue stays longer than this, however slowly it is said. */
const LONGEST_CUE_MS = 6_000
/** A last word this short is not left as a cue by itself, where the one before has room. */
const ORPHAN_WIDTH = 8
/** A cue stays this long after its last word, or until the next cue when that begins sooner. */
const LINGER_MS = 300
/** Cues this close run on without a gap, so the caption does not flicker. */
const CLOSE_GAP_MS = 500

const MARK = /\p{M}/u
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

/** How wide a text is, roughly, in letters of ordinary width: marks that sit on another letter take no room, and Chinese, Japanese and Korean letters take two. */
export function widthOf(text: string): number {
  let width = 0
  for (const letter of text) width += MARK.test(letter) ? 0 : WIDE.test(letter) ? 2 : 1
  return width
}

/* The cues of a talk, in order. Each sentence is split into pieces of
   about the same width, none wider than a cue may be, and a piece ends
   early at a pause. */
export function cuesOf(words: Word[], all: Sentence[]): Cue[] {
  const cues: Cue[] = []
  for (const sentence of all) {
    const whole = widthOf(sentence.text)
    // A little under the most a cue holds, so the pieces of an even split have room for a longer word.
    const pieces = Math.max(1, Math.ceil(whole / (MAX_CUE_WIDTH * 0.9)))
    const aim = whole / pieces
    const runs: [number, number][] = []
    let first = sentence.first
    for (let at = sentence.first + 1; at <= sentence.last; at++) {
      const before = widthOf(textOf(words, first, at - 1))
      const withIt = widthOf(textOf(words, first, at))
      const paused = words[at].start - words[at - 1].end > CUE_PAUSE_MS
      const long = words[at].end - words[first].start > LONGEST_CUE_MS
      // The break falls where the piece is nearest the width aimed for.
      const full = withIt > MAX_CUE_WIDTH || (pieces > 1 && withIt - aim > aim - before)
      if (paused || long || full) {
        runs.push([first, at - 1])
        first = at
      }
    }
    runs.push([first, sentence.last])

    // A short last piece joins the one before it, unless a pause set them apart.
    const last = runs[runs.length - 1]
    const before = runs[runs.length - 2]
    if (
      before &&
      widthOf(textOf(words, last[0], last[1])) <= ORPHAN_WIDTH &&
      widthOf(textOf(words, before[0], last[1])) <= MAX_CUE_WIDTH + ORPHAN_WIDTH &&
      words[last[0]].start - words[before[1]].end <= CUE_PAUSE_MS &&
      words[last[1]].end - words[before[0]].start <= LONGEST_CUE_MS
    ) {
      runs.splice(-2, 2, [before[0], last[1]])
    }
    for (const [from, to] of runs) cues.push({ key: from, start: words[from].start, end: words[to].end, text: textOf(words, from, to) })
  }
  return cues
}

/* The captions of one clip: the cues said between its two ends, timed
   from its start, each with the creator's words where they put a line
   right. A cue the creator emptied is kept, with no words, so the page
   can still show it to be filled in again. */
export function clipCues(cues: Cue[], clip: { startMs: number; endMs: number }, edits: CaptionEdits = {}): ShownCue[] {
  const length = clip.endMs - clip.startMs
  const within = (ms: number) => Math.min(length, Math.max(0, Math.round(ms - clip.startMs)))
  const inside = cues.filter((cue) => {
    const middle = (cue.start + cue.end) / 2
    return middle >= clip.startMs && middle <= clip.endMs
  })
  return inside.map((cue, at) => {
    const next = inside[at + 1]
    const until = next && next.start - cue.end <= CLOSE_GAP_MS ? next.start : Math.min(cue.end + LINGER_MS, next?.start ?? Infinity)
    return { key: cue.key, startMs: within(cue.start), endMs: within(until), text: edits[cue.key] ?? cue.text }
  })
}

/** The caption showing at a moment of the clip, or null between two. */
export function cueAt(cues: ShownCue[], ms: number): ShownCue | null {
  let low = 0
  let high = cues.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (cues[middle].endMs <= ms) low = middle + 1
    else if (cues[middle].startMs > ms) high = middle - 1
    else return cues[middle].text ? cues[middle] : null
  }
  return null
}

/** A corrected line as it is kept: one line of plain words, no longer than a line may be. */
export const tidyCaption = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, MAX_CAPTION_LENGTH).trim()

/* The corrections worth keeping for a talk: those of a cue that exists,
   which say something other than what was heard. Everything else is
   dropped, so a correction typed back to the original leaves nothing
   behind. */
export function tidyEdits(cues: Cue[], edits: CaptionEdits): CaptionEdits {
  const kept: CaptionEdits = {}
  for (const cue of cues) {
    const said = edits[cue.key]
    if (typeof said !== "string") continue
    const text = tidyCaption(said)
    if (text !== cue.text) kept[cue.key] = text
  }
  return kept
}

/* Where a line may be broken: at a space, after a Tibetan tsheg or shad,
   and between two Chinese, Japanese or Korean letters. Joined back
   together the pieces are the text. */
const PIECE =
  /\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[^\s་།\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+[་།]*|[་།]+/gu
/** A line does not begin with one of these: a full stop, a comma, a closing bracket. */
const CLOSES = /^[\p{Pe}\p{Pf}\p{Po}]/u
/** The most lines a caption is set in. */
const MOST_LINES = 3

export type Layout = {
  lines: string[]
  /** How much smaller than planned the letters must be for the widest line to fit: 1 when it fits as it is. */
  scale: number
}

/* Sets a caption in as few lines as it fits in, up to three, with the
   lines as even as they can be made: the widest line is as narrow as any
   split allows. Words that do not fit even so are made smaller. `measure`
   says how wide a piece of text is at the planned size. */
export function layout(text: string, measure: (text: string) => number, maxWidth: number): Layout {
  const plain = text.replace(/\s+/g, " ").trim()
  if (!plain) return { lines: [], scale: 1 }
  const pieces = plain.match(PIECE) ?? [plain]
  const widths = new Map<string, number>()
  /** The line from one piece to before another, and its width; null where a line may not be. */
  const line = (from: number, to: number) => {
    if (from > 0 && CLOSES.test(pieces[from])) return null
    const said = pieces.slice(from, to).join("").trim()
    if (!said) return null
    let width = widths.get(said)
    if (width === undefined) widths.set(said, (width = measure(said)))
    return { said, width }
  }

  type Set = { lines: string[]; widest: number }
  const known = new Map<string, Set | null>()
  /** The pieces from `from` on, in exactly `count` lines, as evenly as can be. */
  const set = (from: number, count: number): Set | null => {
    const key = `${from}:${count}`
    const before = known.get(key)
    if (before !== undefined) return before
    let best: Set | null = null
    if (count === 1) {
      const only = line(from, pieces.length)
      best = only && { lines: [only.said], widest: only.width }
    } else {
      for (let to = from + 1; to < pieces.length; to++) {
        const head = line(from, to)
        // Past the best so far already: a longer first line is only wider.
        if (head && best && head.width >= best.widest) break
        const rest = head && set(to, count - 1)
        if (!head || !rest) continue
        const widest = Math.max(head.width, rest.widest)
        if (!best || widest < best.widest) best = { lines: [head.said, ...rest.lines], widest }
      }
    }
    known.set(key, best)
    return best
  }

  let tightest: Set | null = null
  for (let count = 1; count <= MOST_LINES; count++) {
    const tried = set(0, count)
    if (!tried) continue
    if (tried.widest <= maxWidth) return { lines: tried.lines, scale: 1 }
    if (!tightest || tried.widest < tightest.widest) tightest = tried
  }
  if (!tightest) return { lines: [plain], scale: Math.min(1, maxWidth / Math.max(1, measure(plain))) }
  return { lines: tightest.lines, scale: Math.min(1, maxWidth / tightest.widest) }
}
