/* What the Clipper is, in the parts the browser and the server both need:
   what a source may be, how the words of a talk become numbered
   sentences, where a clip is cut, and what is kept of the passages the AI
   picks. Safe to import in the browser.

   The one idea everything here serves: the AI is never asked for a time.
   It reads numbered sentences and answers with numbers; the times come
   from the words, here, in code (docs/clipper-research.md). */

/** The video a creator brings: about an hour of talk. */
export const SOURCE_MIMES = ["video/mp4", "video/quicktime"] as const
export const MAX_SOURCE_BYTES = 4_000_000_000
export const MAX_SOURCE_MS = 75 * 60_000
/** Every source one creator may keep at once. Apart from the room for posts (lib/media-rules.ts). */
export const SOURCE_QUOTA_BYTES = 20_000_000_000

/** The talk's sound, taken out of the video by the browser for the transcriber. */
export const SOUND_MIMES = ["audio/webm", "audio/mp4"] as const
export type SoundMime = (typeof SOUND_MIMES)[number]
/** An hour of sound as the browser makes it is about 14 MB; an hour copied as a phone recorded it, about 58 MB. */
export const MAX_SOUND_BYTES = 64_000_000
/** What the browser encodes the sound to: speech, one channel. */
export const SOUND_BITRATE = 32_000

export const MAX_NOTE_LENGTH = 300
export const MAX_TITLE_LENGTH = 150
export const MAX_REASON_LENGTH = 400

/** About how many clips one proposal keeps. */
export const PROPOSALS = 10
/** The shortest clip the AI proposes. */
export const SHORTEST_PROPOSAL_MS = 30_000
/** The longest clip a creator can ask for, in seconds: 90 unless they ask for three minutes. */
export const LONGEST = [90, 180] as const
export type Longest = (typeof LONGEST)[number]
export const DEFAULT_LONGEST: Longest = 90
export const isLongest = (seconds: number): seconds is Longest => (LONGEST as readonly number[]).includes(seconds)

/** What a clip may be once the creator has moved its ends or marked their own. */
export const SHORTEST_CLIP_MS = 5_000
export const LONGEST_CLIP_MS = 180_000

/* waiting    the source is known and its sound has not arrived
   listening  the sound is with the transcriber
   choosing   the transcript is kept and clips are being proposed
   ready      there is a transcript, and whatever was proposed
   failed     a step gave up; `errorMessage` says why */
export const SOURCE_STATUSES = ["waiting", "listening", "choosing", "ready", "failed"] as const
export type SourceStatus = (typeof SOURCE_STATUSES)[number]

/** How long one worker may hold a step before it is presumed gone (a deploy, a crash). */
export const STEP_LEASE_MS = 15 * 60_000
/** How many times a step is tried before the source fails. */
export const MAX_STEP_ATTEMPTS = 3

/* One word as it was heard, with when it starts and ends, in milliseconds
   from the start of the video. The one shape every transcriber's answer
   is turned into (lib/script/agents/transcribe.ts). */
export type Word = {
  text: string
  start: number
  end: number
  /** True when nothing separates it from the next word (Tibetan, Chinese): they are written without a space. */
  joined?: true
  /** The language it was heard in ("en", "bo"), where the transcriber says. */
  language?: string
  /** Who said it, where the transcriber says. */
  speaker?: string
}

/** A run of words that reads as one sentence. Numbered from 1, as the AI is shown them. */
export type Sentence = {
  number: number
  /** Its first and last word, as places in the words. */
  first: number
  last: number
  start: number
  end: number
  text: string
}

/* Where a sentence ends: Latin stops, the Chinese and Japanese ones, the
   Devanagari danda and the Tibetan shad, each with any closing quote or
   bracket after it. */
const STOP = /[.!?…。！？।॥།༎༔]["'”’»)\]」』]*$/
/** Words that end in a stop without ending a sentence. */
const ABBREVIATION = /^(mr|mrs|ms|dr|prof|ven|rev|st|vs|e\.g|i\.e)\.$/i
/** A sentence that runs on past this without a stop is split where the speaker paused longest. */
const LONGEST_SENTENCE_MS = 25_000

/** The words from `first` to `last` as they are written: a space between two, unless they are joined. */
export const textOf = (words: Word[], first: number, last: number) => {
  let text = ""
  for (let at = first; at <= last; at++) text += words[at].text + (at < last && !words[at].joined ? " " : "")
  return text
}

/** No piece of a split run is shorter than this, so a run is never split into single words. */
const SHORTEST_PIECE_MS = 4_000

/* Splits a run that has no stop in it. A transcriber that stretches a
   word's end over the silence after it leaves no gap between words, so a
   pause is measured from one word's start to the next's. Where the
   speaker never paused, the run is halved. */
function splitAtPauses(words: Word[], first: number, last: number): [number, number][] {
  const opens = words[first].start
  const closes = words[last].end
  if (closes - opens <= LONGEST_SENTENCE_MS) return [[first, last]]
  const middle = (opens + closes) / 2
  let at = -1
  let longest = -1
  for (let word = first; word < last; word++) {
    const next = words[word + 1].start
    if (next - opens < SHORTEST_PIECE_MS || closes - next < SHORTEST_PIECE_MS) continue
    const pause = next - words[word].start
    const nearer = at >= 0 && Math.abs(next - middle) < Math.abs(words[at + 1].start - middle)
    if (pause > longest || (pause === longest && nearer)) {
      longest = pause
      at = word
    }
  }
  if (at < 0) return [[first, last]]
  return [...splitAtPauses(words, first, at), ...splitAtPauses(words, at + 1, last)]
}

/** The words as numbered sentences. The same words always give the same sentences, so they are never stored. */
export function sentences(words: Word[]): Sentence[] {
  const runs: [number, number][] = []
  let first = 0
  for (let at = 0; at < words.length; at++) {
    const text = words[at].text.trim()
    const ends = at === words.length - 1 || (STOP.test(text) && !ABBREVIATION.test(text))
    if (!ends) continue
    runs.push(...splitAtPauses(words, first, at))
    first = at + 1
  }
  return runs.map(([from, to], index) => ({
    number: index + 1,
    first: from,
    last: to,
    start: words[from].start,
    end: words[to].end,
    text: textOf(words, from, to),
  }))
}

/** A little air before the first word and after the last, where the talk has it. */
const PAD_BEFORE_MS = 150
const PAD_AFTER_MS = 250

export type Cut = { startMs: number; endMs: number }

/* Where a clip of these words is cut: just before the first and just
   after the last, and never into the word on either side. */
export function cutFor(words: Word[], first: number, last: number): Cut {
  const opens = words[first].start
  const closes = Math.max(words[last].end, opens)
  const before = first > 0 ? Math.min(words[first - 1].end, opens) : 0
  const after = last < words.length - 1 ? Math.max(words[last + 1].start, closes) : closes + PAD_AFTER_MS
  return {
    startMs: Math.round(Math.max(opens - PAD_BEFORE_MS, before, 0)),
    endMs: Math.round(Math.min(closes + PAD_AFTER_MS, after)),
  }
}

/** The cut for a run of whole sentences, named by their numbers. */
export const cutOfSentences = (words: Word[], all: Sentence[], first: number, last: number): Cut =>
  cutFor(words, all[first - 1].first, all[last - 1].last)

/* Which sentences a clip holds: those whose middle lies inside it. Null
   when it holds none. A clip's ends sit in the pauses between sentences,
   so this finds the same sentences the clip was cut from. */
export function span(all: Sentence[], cut: Cut): { first: number; last: number } | null {
  const inside = all.filter((sentence) => {
    const middle = (sentence.start + sentence.end) / 2
    return middle >= cut.startMs && middle <= cut.endMs
  })
  return inside.length ? { first: inside[0].number, last: inside[inside.length - 1].number } : null
}

/** Why a clip cannot be what was asked, as data: a page writes it in the reader's language (components/clipper/refusals.ts). */
export type ClipRefusal = { reason: "tooShort"; seconds: number } | { reason: "tooLong"; minutes: number }

export function whyNotClip(cut: Cut): ClipRefusal | null {
  const length = cut.endMs - cut.startMs
  if (length < SHORTEST_CLIP_MS) return { reason: "tooShort", seconds: SHORTEST_CLIP_MS / 1000 }
  if (length > LONGEST_CLIP_MS) return { reason: "tooLong", minutes: LONGEST_CLIP_MS / 60_000 }
  return null
}

/** The same refusal in English, for the server, whose refusals are not translated. */
export function refusalForClip(cut: Cut): string | null {
  const why = whyNotClip(cut)
  if (!why) return null
  return why.reason === "tooShort" ? `A clip is at least ${why.seconds} seconds long.` : `A clip is at most ${why.minutes} minutes long.`
}

export type Edge = "start" | "end"

/* A clip with one end moved by a sentence: `earlier` takes the start back
   a sentence or the end in by one, and so on. Null when there is no
   sentence to move to, or the clip would have none left. */
export function moveEdge(words: Word[], all: Sentence[], cut: Cut, edge: Edge, direction: "earlier" | "later"): Cut | null {
  const now = span(all, cut)
  if (!now) return null
  const by = direction === "earlier" ? -1 : 1
  const first = edge === "start" ? now.first + by : now.first
  const last = edge === "end" ? now.last + by : now.last
  if (first < 1 || last > all.length || first > last) return null
  return cutOfSentences(words, all, first, last)
}

/** What the AI answers with for one clip: sentence numbers and words, never a time. */
export type Picked = { first: number; last: number; title: string; reason: string }

export type Proposal = Cut & { title: string; reason: string; first: number; last: number }

export const tidy = (text: string, most: number) => text.replace(/\s+/g, " ").trim().slice(0, most)

/* What is kept of the AI's picks, best first as it gave them. A pick that
   names a sentence that is not there is dropped; one too short grows by
   whole sentences and one too long loses its last ones; of two that
   mostly cover the same stretch the earlier stays. At most `keep`. */
export function checkPicks(
  words: Word[],
  all: Sentence[],
  picks: Picked[],
  { longestMs, shortestMs = SHORTEST_PROPOSAL_MS, keep = PROPOSALS }: { longestMs: number; shortestMs?: number; keep?: number },
): Proposal[] {
  const kept: Proposal[] = []
  for (const pick of picks) {
    if (kept.length >= keep) break
    let { first, last } = pick
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last > all.length || first > last) continue
    const title = tidy(pick.title, MAX_TITLE_LENGTH)
    if (!title) continue
    const length = () => {
      const cut = cutOfSentences(words, all, first, last)
      return cut.endMs - cut.startMs
    }
    // Too short: take in what follows, and when the talk ends there, what came before.
    while (length() < shortestMs && (last < all.length || first > 1)) {
      if (last < all.length) last++
      else first--
    }
    // Too long: a tenth over is let be, more than that loses its last sentences.
    if (length() > longestMs * 1.1) while (length() > longestMs && last > first) last--
    if (length() < shortestMs || length() > longestMs * 1.1) continue
    const cut = cutOfSentences(words, all, first, last)
    const same = kept.some((other) => {
      const shared = Math.min(cut.endMs, other.endMs) - Math.max(cut.startMs, other.startMs)
      return shared > Math.min(cut.endMs - cut.startMs, other.endMs - other.startMs) / 2
    })
    if (same) continue
    kept.push({ ...cut, first, last, title, reason: tidy(pick.reason, MAX_REASON_LENGTH) })
  }
  return kept
}

/** A long talk is read a section at a time, each overlapping the last, so that no part of it is skimmed. */
const SECTION_MS = 10 * 60_000
const SECTION_OVERLAP_MS = 60_000
/** A talk up to this long is read in one go. */
const ONE_READING_MS = 15 * 60_000

/** The sections a talk is read in, as first and last sentence numbers. */
export function sections(all: Sentence[]): { first: number; last: number }[] {
  if (all.length === 0) return []
  const ends = all[all.length - 1].end
  if (ends - all[0].start <= ONE_READING_MS) return [{ first: 1, last: all.length }]
  const found: { first: number; last: number }[] = []
  for (let from = all[0].start; from < ends; from += SECTION_MS - SECTION_OVERLAP_MS) {
    const inside = all.filter((sentence) => sentence.end > from && sentence.start < from + SECTION_MS)
    if (inside.length === 0) continue
    const section = { first: inside[0].number, last: inside[inside.length - 1].number }
    // The last stretch, when it is all overlap, adds nothing.
    if (found.length && section.last === found[found.length - 1].last) break
    found.push(section)
  }
  return found
}

/** "3:41", "1:02:07": a place in the talk. */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = String(seconds % 60).padStart(2, "0")
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`
}

/** "45 sec", "1 min 20 sec": how long a clip runs. */
export function lengthLabel(ms: number): string {
  const seconds = Math.round(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return [minutes ? `${minutes} min` : "", rest || !minutes ? `${rest} sec` : ""].filter(Boolean).join(" ")
}

const megabytes = (bytes: number) =>
  bytes >= 1_000_000_000
    ? `${(bytes / 1_000_000_000).toLocaleString("en", { maximumFractionDigits: 1 })} GB`
    : `${Math.round(bytes / 1_000_000).toLocaleString("en")} MB`

/** Why the Clipper will not take this video, as data: a page writes it in the reader's language (components/clipper/refusals.ts). */
export type SourceRefusal =
  | { reason: "type" }
  | { reason: "empty" }
  | { reason: "tooLarge"; limitBytes: number; bytes: number }
  | { reason: "tooLong"; limitMinutes: number; minutes: number }

/** Null when the Clipper will take it. The length is as the browser measured it, when it could. */
export function whyNotSource(file: { type: string; size: number }, durationMs?: number | null): SourceRefusal | null {
  if (!(SOURCE_MIMES as readonly string[]).includes(file.type)) return { reason: "type" }
  if (file.size === 0) return { reason: "empty" }
  if (file.size > MAX_SOURCE_BYTES) return { reason: "tooLarge", limitBytes: MAX_SOURCE_BYTES, bytes: file.size }
  if (durationMs && durationMs > MAX_SOURCE_MS)
    return { reason: "tooLong", limitMinutes: MAX_SOURCE_MS / 60_000, minutes: Math.round(durationMs / 60_000) }
  return null
}

/** The same refusal in English, for the server, whose refusals are not translated. */
export function refusalForSource(file: { type: string; size: number }, durationMs?: number | null): string | null {
  const why = whyNotSource(file, durationMs)
  if (!why) return null
  if (why.reason === "type") return "The Clipper takes MP4 and MOV video."
  if (why.reason === "empty") return "That file is empty."
  if (why.reason === "tooLarge") return `A video can be up to ${megabytes(why.limitBytes)}; this one is ${megabytes(why.bytes)}.`
  return `A video can be up to ${why.limitMinutes} minutes long; this one runs ${why.minutes}.`
}

/* The picture of a made clip.

   A talk is filmed wide and watched upright. "upright-crop" keeps a
   9:16 window of the picture, placed by `focus`; "upright-blur" keeps the
   whole picture, set on a blurred copy of itself that fills the rest;
   "wide" leaves the picture as it is. A window too narrow for what
   matters (a teacher and the board beside them) is widened by `spread`,
   as far as the whole picture: what it then keeps is set on a blurred
   copy of itself, as the whole picture is. `renderPlan` turns a clip and the
   size of its video into the job itself: what to cut, what to crop and
   how large the result is. Whatever makes the clip (the creator's browser
   today, lib/clipper/make.ts) follows the plan and decides nothing. */

export const SHAPES = ["upright-crop", "upright-blur", "wide"] as const
export type Shape = (typeof SHAPES)[number]
/** How a clip begins: the picture as it was filmed, until the creator chooses another shape. */
export const DEFAULT_SHAPE: Shape = "wide"
export const isShape = (value: string): value is Shape => (SHAPES as readonly string[]).includes(value)
export const SHAPE_NAMES: Record<Shape, string> = {
  "upright-crop": "Upright, cropped",
  "upright-blur": "Upright, whole picture",
  wide: "As filmed",
}
/** What each shape gives, in a few words, beside its name. */
export const SHAPE_HINTS: Record<Shape, string> = {
  "upright-crop": "Fills a phone screen",
  "upright-blur": "Nothing is cut off",
  wide: "Stays as it is",
}

/* Captions: the words of the clip written on its picture, a line or two
   at a time, as they are said (lib/clipper/captions.ts). A creator turns
   them on for a clip and can put a line's words right: what they wrote
   is kept by the place of the line's first word in the talk. */
export type CaptionEdits = Record<string, string>
/** The longest a corrected line may be. */
export const MAX_CAPTION_LENGTH = 90

/** One caption of a clip: when it shows, in milliseconds from the clip's start, and what it says. Empty words show nothing. */
export type ShownCue = { key: number; startMs: number; endMs: number; text: string }

/** What a made clip was made from. A clip whose start, end, shape or captions have changed since is no longer current. `spread` is absent for a window that was not widened. `captions` is null without them, and otherwise the lines the creator corrected. */
export type Made = { startMs: number; endMs: number; shape: Shape; focus: number; spread?: number; captions?: CaptionEdits | null }

/** Which part of the picture an upright crop keeps: where its window sits, and how far it is widened. */
export type Framing = { focus: number; spread: number }

const sameEdits = (a: CaptionEdits | null | undefined, b: CaptionEdits | null | undefined) => {
  if (!a || !b) return !a && !b
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

/** The focus as it is kept: a whole number from 0 to 100, and the middle for a shape that does not crop. */
export const tidyFocus = (shape: Shape, focus: number) =>
  shape === "upright-crop" && Number.isFinite(focus) ? Math.min(100, Math.max(0, Math.round(focus))) : 50

/** The spread as it is kept: a whole number from 0 (the upright window alone) to 100 (the whole width), and 0 for a shape that does not crop. */
export const tidySpread = (shape: Shape, spread: number | null | undefined) =>
  shape === "upright-crop" && typeof spread === "number" && Number.isFinite(spread) ? Math.min(100, Math.max(0, Math.round(spread))) : 0

export const sameMade = (a: Made, b: Made) =>
  a.startMs === b.startMs &&
  a.endMs === b.endMs &&
  a.shape === b.shape &&
  tidyFocus(a.shape, a.focus) === tidyFocus(b.shape, b.focus) &&
  tidySpread(a.shape, a.spread) === tidySpread(b.shape, b.spread) &&
  sameEdits(a.captions, b.captions)

/** Width over height of an upright clip. */
const UPRIGHT = 9 / 16
/** The longest side a clip is made with. */
const LONGEST_SIDE = 1920
/** The shortest an upright clip is made: networks treat anything under this as low quality. */
const SHORTEST_UPRIGHT = 1280
/** Bits a second for each pixel of the picture: about 6 Mbps at 1080 by 1920. */
const BITS_PER_PIXEL = 3
export const CLIP_SOUND_BITRATE = 128_000
export const CLIP_MIME = "video/mp4"

/** Encoders want even sizes. */
const even = (value: number) => Math.max(2, Math.round(value / 2) * 2)

export type Rectangle = { left: number; top: number; width: number; height: number }

/** How a clip's captions are written on it, in the clip's own pixels. */
export type CaptionPlan = {
  cues: ShownCue[]
  /** The height of the letters. */
  fontSize: number
  /** The widest a line may be. */
  maxWidth: number
  /** Where the lines sit: their middle at `y` on an upright clip, clear of what the networks draw at the bottom; their foot at `y` on a wide one. */
  anchor: "middle" | "bottom"
  y: number
}

export type RenderPlan = {
  startSeconds: number
  endSeconds: number
  /** The size of the clip. */
  width: number
  height: number
  /** The part of the video's picture that is kept, in its own pixels; null for all of it. */
  crop: Rectangle | null
  /** Whether what is kept of the picture is set on a blurred copy of itself that fills the clip. */
  backdrop: boolean
  /** The captions to write on it, or null for none. */
  captions: CaptionPlan | null
  videoBitrate: number
  soundBitrate: number
}

/** Where and how large captions are on a clip of this size. */
export function captionPlan(size: { width: number; height: number }, cues: ShownCue[]): CaptionPlan {
  const upright = size.height > size.width
  return {
    cues,
    fontSize: Math.round(Math.min(size.width, size.height) * 0.058),
    maxWidth: Math.round(size.width * (upright ? 0.86 : 0.7)),
    anchor: upright ? "middle" : "bottom",
    y: Math.round(size.height * (upright ? 0.72 : 0.93)),
  }
}

/** The window of an upright crop in a picture of this size, placed by `focus` and widened by `spread`. A picture already narrower than upright loses its top and bottom evenly, and has nothing to widen into. */
export function cropWindow(picture: { width: number; height: number }, focus: number, spread = 0): Rectangle {
  const { width, height } = picture
  if (width / height > UPRIGHT) {
    const upright = Math.min(width, even(height * UPRIGHT))
    const kept = Math.min(width, even(upright + ((width - upright) * tidySpread("upright-crop", spread)) / 100))
    return { left: Math.round(((width - kept) * tidyFocus("upright-crop", focus)) / 100), top: 0, width: kept, height }
  }
  const kept = Math.min(height, even(width / UPRIGHT))
  return { left: 0, top: Math.round((height - kept) / 2), width, height: kept }
}

/** The job of making a clip from a video whose picture is this size, as it is shown (after any rotation). `cues` are its captions, when it has them. */
export function renderPlan(made: Made, picture: { width: number; height: number }, cues: ShownCue[] | null = null): RenderPlan {
  const times = { startSeconds: made.startMs / 1000, endSeconds: made.endMs / 1000 }
  const sized = (width: number, height: number, crop: Rectangle | null, backdrop: boolean): RenderPlan => ({
    ...times,
    width,
    height,
    crop,
    backdrop,
    captions: cues && cues.some((cue) => cue.text) ? captionPlan({ width, height }, cues) : null,
    videoBitrate: Math.round(width * height * BITS_PER_PIXEL),
    soundBitrate: CLIP_SOUND_BITRATE,
  })
  if (made.shape === "wide") {
    // Never made larger than it was filmed.
    const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height))
    return sized(even(picture.width * scale), even(picture.height * scale), null, false)
  }
  const crop = made.shape === "upright-crop" ? cropWindow(picture, made.focus, made.spread) : null
  const tall = crop ? crop.height : Math.max(picture.width, picture.height)
  const height = even(Math.min(LONGEST_SIDE, Math.max(SHORTEST_UPRIGHT, tall)))
  // A widened window no longer fills an upright clip, so it is set on a backdrop as the whole picture is.
  const widened = crop !== null && crop.width > cropWindow(picture, made.focus).width
  return sized(even(height * UPRIGHT), height, crop, made.shape === "upright-blur" || widened)
}

/** A file name for a made clip, from its title: "Patience is not waiting.mp4". */
export function clipFilename(title: string): string {
  const name = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "")
    .slice(0, 80)
    .trim()
  return `${name || "clip"}.mp4`
}

/* What the pages know. */

export const CLIP_STATUSES = ["proposed", "making", "made", "failed"] as const
export type ClipStatus = (typeof CLIP_STATUSES)[number]

/** The video made of a clip, as the pages see it. */
export type ClipFile = {
  assetId: string
  /** A link to watch it from, and one that saves it under the clip's title; null where storage is not set up. */
  url: string | null
  downloadUrl: string | null
  bytes: number
  /** Whether it is the clip as it now stands: made from this start, end, shape and captions. */
  current: boolean
}

export type ClipView = {
  id: string
  startMs: number
  endMs: number
  title: string
  /** Why it stands alone, as the AI put it. Empty for a clip the creator marked. */
  reason: string
  origin: "proposed" | "own"
  /** Whether the creator has changed it since it was proposed. */
  edited: boolean
  status: ClipStatus
  shape: Shape
  /** For the cropped shape, which part of the picture shows: 0 its left edge, 100 its right. */
  focus: number
  /** For the cropped shape, how far its window is widened: 0 the upright window alone, 100 the whole width of the picture. */
  spread: number
  /** Whether its words are written on the picture, and the lines the creator has put right. */
  captions: boolean
  captionEdits: CaptionEdits
  /** The video made of it, once one has been. */
  file: ClipFile | null
}

/** What a clip would be made from as it now stands. */
export const madeOf = (clip: Pick<ClipView, "startMs" | "endMs" | "shape" | "focus" | "spread" | "captions" | "captionEdits">): Made => ({
  startMs: clip.startMs,
  endMs: clip.endMs,
  shape: clip.shape,
  focus: clip.focus,
  spread: clip.spread,
  captions: clip.captions ? clip.captionEdits : null,
})

/** Where the video of a source is: on its way up, here, or gone (an upload that never finished). */
export type SourceVideo =
  | { state: "ready"; url: string | null; width: number | null; height: number | null; bytes: number; filename: string }
  | { state: "uploading"; assetId: string; bytes: number; filename: string }
  | { state: "missing" }

export type SourceSummary = {
  id: string
  title: string
  status: SourceStatus
  /** Why the last step failed, in words for the creator. */
  message: string | null
  durationMs: number | null
  clipCount: number
  createdAt: string
}

export type SourceView = SourceSummary & {
  note: string
  longestSeconds: Longest
  language: string | null
  video: SourceVideo
  /** Whether the talk has been written down: the words can be asked for. */
  heard: boolean
  /** Whether a source that failed can be tried again as it is. */
  retryable: boolean
  clips: ClipView[]
}

/** A title for a video from its file's name: "Patience talk 2026" from "patience_talk-2026.final.mp4". */
export function titleFromFilename(filename: string): string {
  const name = filename
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  return (name ? name[0].toUpperCase() + name.slice(1) : "Untitled video").slice(0, MAX_TITLE_LENGTH)
}

/** A title for a clip the creator marked: its opening words. */
export function titleFromWords(text: string): string {
  const plain = text.replace(/\s+/g, " ").trim()
  if (plain.length <= 60) return plain
  const cut = plain.slice(0, 60)
  const space = cut.lastIndexOf(" ")
  return `${space > 30 ? cut.slice(0, space) : cut}…`
}
