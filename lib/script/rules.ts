import { z } from "zod"

import { skillFor, STORY, type Skill } from "@/lib/script/skills"

/* What a script is, in the parts the browser and the server both need:
   the lengths a creator can ask for, the shape of a story's brief,
   how a citation is written into the text, and what a tag may
   be. Safe to import in the browser. */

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

/* A story is planned before it is written. The brief is the plan: what the
   story means in one sentence, who it is about and what they want, where
   it happens, its beats, and the teaching behind it. The story agent
   writes it, the creator edits it, and the script is written from it.

   The beats are the skill's (lib/script/skills.ts): a brief planned from
   a skill names it, and one that names none is the studio's own story, in
   the six beats every story of ours has (the structure the team's coach
   teaches). Every brief written before skills is one of those. */
export const BEATS = STORY.beats
export type BeatKey = string

const line = (most: number) => z.string().trim().min(1).max(most)
const BEAT_LENGTH = 1_000

/** A brief's parts other than its beats, as the story agent writes them. */
const briefParts = {
  /** What the story means, in one sentence. */
  meaning: line(300),
  /** The main character, and what they want: who the pictures follow. */
  character: line(600),
  /** Where and when it happens. */
  setting: line(600),
  /** The teaching behind the story, and where it comes from. */
  teaching: line(1_000),
}

export const briefSchema = z
  .object({
    ...briefParts,
    /** The skill it was planned from. Absent for the studio's own story. */
    skill: z.string().max(40).optional(),
    /** Each of the skill's beats, by its key, a short paragraph. */
    beats: z.record(z.string(), line(BEAT_LENGTH)),
  })
  .superRefine((brief, context) => {
    const skill = skillFor(brief.skill)
    if (!skill) {
      context.addIssue({ code: "custom", path: ["skill"], message: "No such skill." })
      return
    }
    const keys = Object.keys(brief.beats)
    if (keys.length !== skill.beats.length || skill.beats.some((beat) => !keys.includes(beat.key))) {
      context.addIssue({ code: "custom", path: ["beats"], message: `The beats are not ${skill.name}'s.` })
    }
  })
export type Brief = z.infer<typeof briefSchema>

/** The brief as the story agent answers it for `skill`: its own beats, each required. The skill's id is added after. */
export function planSchema(skill: Skill) {
  return z.object({
    ...briefParts,
    beats: z.object(Object.fromEntries(skill.beats.map((beat) => [beat.key, line(BEAT_LENGTH)]))),
  })
}

/* A passage of the library by what it is there: its text, the edition
   read, and its segments in reading order. It is how the Library tool
   hands a passage to the Write page ("Write a story from this"), in the
   address as `<text>.<edition>.<segment>,<segment>`. It names a passage
   and carries none of its words: the server reads them from the library
   again, so a hand-edited address cannot put words in a text's mouth. */
const libraryId = z.string().regex(/^[\w-]{1,100}$/)
export const passageRef = z.object({
  textId: libraryId,
  editionId: libraryId,
  segmentIds: z.array(libraryId).min(1).max(12),
})
export type PassageRef = z.infer<typeof passageRef>

export const encodePassageRef = (passage: PassageRef) => `${passage.textId}.${passage.editionId}.${passage.segmentIds.join(",")}`

/** The passage an address names, or null for anything else. */
export function parsePassageRef(value: unknown): PassageRef | null {
  if (typeof value !== "string") return null
  const [textId, editionId, segments, ...rest] = value.split(".")
  if (rest.length > 0 || segments === undefined) return null
  const parsed = passageRef.safeParse({ textId, editionId, segmentIds: segments.split(",") })
  return parsed.success ? parsed.data : null
}

/* What the Write page sends to start a stage (app/api/scripts/generate):
   `brief` plans a story from a request, and from a passage of the library
   when the creator came from the Library tool with one; `script` writes
   the script of a planned story, from the brief as the creator edited it;
   `revise` writes a finished script again, with the creator's notes. */
export const generateInput = z.discriminatedUnion("stage", [
  z.object({
    stage: z.literal("brief"),
    prompt: z.string(),
    durationSeconds: z.number(),
    passage: passageRef.optional(),
    /** The skill to plan it from; none is the studio's own story. */
    skill: z.string().max(40).optional(),
  }),
  z.object({ stage: z.literal("script"), id: z.uuid(), brief: briefSchema }),
  z.object({ stage: z.literal("revise"), id: z.uuid(), notes: z.string() }),
])
export type GenerateInput = z.infer<typeof generateInput>
export type Stage = GenerateInput["stage"]

/* After the script, the look: how the story is to be drawn, and who and
   what is in it. The cast agent proposes a style (the medium and texture
   of the pictures, in words a picture model follows), a palette, and the
   cast: each character, and each prop and place that recurs, with its
   appearance in words and the features that must stay the same from one
   picture to the next, placed ("a mala on the left wrist"). The creator
   edits all of it, then approves the look, which fixes the style; the
   cast is drawn after that, one design sheet each, and every later picture
   is drawn with the sheets beside it. */
export const CHARACTER_ROLES = [
  { key: "character", label: "Character" },
  { key: "prop", label: "Prop" },
  { key: "place", label: "Place" },
] as const
export type CharacterRole = (typeof CHARACTER_ROLES)[number]["key"]

/** The shape of a picture: the video's. Fixed once the first frame is drawn. */
export const FORMATS = ["16:9", "9:16", "1:1"] as const
export type Format = (typeof FORMATS)[number]
export const DEFAULT_FORMAT: Format = "16:9"
export const isFormat = (value: string): value is Format => (FORMATS as readonly string[]).includes(value)

export const MAX_CHARACTERS = 12
export const MAX_CHARACTER_NAME_LENGTH = 80
export const MAX_CHARACTER_TEXT_LENGTH = 1_000
export const MAX_STYLE_LENGTH = 1_500
export const MAX_PALETTE_LENGTH = 600
/** How many pictures one creator may have drawn in any 24 hours, sheets and frames together. */
export const MAX_IMAGES_PER_DAY = 60
/** A drawing that has not finished after this long was cut off and counts as failed. */
export const DRAW_TIMEOUT_MS = 5 * 60_000
/** How often the scenes waiting their turn in a run are marked as still waiting, so that DRAW_TIMEOUT_MS does not count the wait. */
export const KEEP_WAITING_MS = 60_000
/** How many frames of one request are drawn at the same time. More is faster, until the provider refuses some. */
export const FRAMES_AT_ONCE = 4

export const castSchema = z.object({
  /** The look of every picture: medium, texture, line, light, in one paragraph. */
  style: line(MAX_STYLE_LENGTH),
  /** The colours the pictures keep to. */
  palette: line(MAX_PALETTE_LENGTH),
  cast: z
    .array(
      z.object({
        name: line(MAX_CHARACTER_NAME_LENGTH),
        role: z.enum(["character", "prop", "place"]),
        /** How it looks, in words a picture could be drawn from. */
        description: line(MAX_CHARACTER_TEXT_LENGTH),
        /** What must stay the same in every picture, each feature placed. */
        features: z.string().trim().max(MAX_CHARACTER_TEXT_LENGTH),
      }),
    )
    .min(1)
    .max(MAX_CHARACTERS),
})
export type CastProposal = z.infer<typeof castSchema>
export type CastMember = CastProposal["cast"][number]

/** Where a cast member's design sheet stands. A drawing older than DRAW_TIMEOUT_MS reads as failed. */
export type SheetStatus = "none" | "drawing" | "drawn" | "failed"

/** What every picture of a story is drawn with: the approved style and palette, and the shape. */
export type Look = { style: string; palette: string; format: Format }

/* After the sheets, the storyboard: one picture (a keyframe) for each
   scene, drawn from the scene's visual direction with the sheets of the
   cast members in the scene beside it, so they look as they do on their
   sheets. A frame keeps the cue it was drawn for; when the script is
   edited and the cue changes, the frame is stale and says so. */
export type FrameStatus = "drawing" | "drawn" | "failed"
/** How many sheets go with a frame's prompt at most: the model takes only so many reference pictures. */
export const MAX_REFERENCE_SHEETS = 5
export const MAX_FRAME_PROMPT_LENGTH = 2_000

/** The cast members a scene has in it: those whose name is in its visual direction or its words. */
export function castIn<T extends { name: string }>(scene: { visual: string | null; narration: string }, cast: T[]): T[] {
  const haystack = `${scene.visual ?? ""}\n${withoutMarkers(scene.narration)}`.toLowerCase()
  return cast.filter((member) => {
    const name = member.name
      .trim()
      .toLowerCase()
      .replace(/^(the|a|an)\s+/, "")
    return name.length > 0 && haystack.includes(name)
  })
}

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

/** A passage as it is pasted where it is quoted: its words, where they are from, and the way to read them on WeBuddhist. */
export function citationText(source: Pick<ScriptSource, "title" | "reference" | "text" | "editionId" | "segmentIds">): string {
  const from = source.reference ? `${source.title}, ${source.reference}` : source.title
  return `“${source.text.trim()}”\n— ${from}\n${readerLink(source)}`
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
  /** True when the times come from the recorded voice-over rather than the word count. */
  measured: boolean
}

type Cues = Record<CueKind, string | null>
const noCues = (): Cues => ({ visual: null, audio: null, text: null })

/** The scenes of `body`, one per paragraph, in order. A cue belongs to the
    paragraph after it, whatever order the cues come in; a cue followed by
    nothing is dropped. A heading or a rule is carried into the paragraph
    after it (or the one before, at the end), since it is not a scene of
    its own. Given `measuredMs`, how long each scene's recording plays
    (measuredDurations), the times come from the recordings where every
    scene has one, and from the word count otherwise. */
export function scenes(body: string, measuredMs?: (number | null)[]): Scene[] {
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

  const measured =
    measuredMs !== undefined &&
    found.length > 0 &&
    found.every((_, index) => typeof measuredMs[index] === "number" && measuredMs[index] > 0)
  const counted = countWords(body) !== null
  const timed = measured || counted
  let start = 0
  return found.map((scene, index) => {
    const words = counted ? (countWords(scene.narration) ?? 0) : null
    const seconds = measured ? (measuredMs[index] as number) / 1000 : words === null ? null : spokenSeconds(words)
    const startSeconds = timed ? start : null
    start += seconds ?? 0
    const endSeconds = timed ? start : null
    return { index: index + 1, ...scene, words, seconds, startSeconds, endSeconds, measured }
  })
}

/** For each of `count` scenes, how long its newest recording plays, where it has one for the words it has now. */
export function measuredDurations(
  clips: { sceneIndex: number; status: string; stale: boolean; durationMs: number | null }[],
  count: number,
): (number | null)[] {
  return Array.from({ length: count }, (_, index) => {
    const clip = clips.find((entry) => entry.sceneIndex === index + 1 && entry.status === "recorded" && !entry.stale && entry.durationMs)
    return clip?.durationMs ?? null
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
export function scenesAsText(
  title: string,
  list: Scene[],
  links: { pictures?: (string | null)[]; sounds?: (string | null)[] } = {},
): string {
  const { pictures, sounds } = links
  const rows = list.map((scene, index) =>
    [
      scene.index,
      scene.startSeconds === null ? "" : timeLabel(scene.startSeconds),
      scene.endSeconds === null ? "" : timeLabel(scene.endSeconds),
      scene.visual ?? "",
      scene.audio ?? "",
      scene.text ?? "",
      plainText(scene.narration).replace(/\s+/g, " "),
      ...(pictures ? [pictures[index] ?? ""] : []),
      ...(sounds ? [sounds[index] ?? ""] : []),
    ].join("\t"),
  )
  const head = [
    "Scene",
    "Start",
    "End",
    "Visual",
    "Audio",
    "Text",
    "Words",
    ...(pictures ? ["Picture"] : []),
    ...(sounds ? ["Voice-over"] : []),
  ]
  return [title, "", head.join("\t"), ...rows].join("\n")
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

/* ---------- the voice-over ---------- */

/** The voices a story can be read in: Gemini's prebuilt voices, by their names, with the voice's gender (as Google gives it) and a word on each. */
export const VOICES = [
  { key: "Kore", label: "Kore", gender: "female", note: "firm and even" },
  { key: "Sulafat", label: "Sulafat", gender: "female", note: "warm" },
  { key: "Aoede", label: "Aoede", gender: "female", note: "breezy" },
  { key: "Leda", label: "Leda", gender: "female", note: "youthful" },
  { key: "Puck", label: "Puck", gender: "male", note: "upbeat" },
  { key: "Charon", label: "Charon", gender: "male", note: "informative" },
  { key: "Orus", label: "Orus", gender: "male", note: "firm and deep" },
  { key: "Enceladus", label: "Enceladus", gender: "male", note: "breathy" },
] as const
export type Voice = (typeof VOICES)[number]["key"]
export const DEFAULT_VOICE: Voice = "Kore"
export const isVoice = (value: string): value is Voice => VOICES.some((voice) => voice.key === value)

/** Where a scene's recording stands. */
export type ClipStatus = "recording" | "recorded" | "failed"
/** How many clips the studio records for one creator in 24 hours. */
export const MAX_CLIPS_PER_DAY = 60
/** How many clips of one request are recorded at the same time, as FRAMES_AT_ONCE. */
export const CLIPS_AT_ONCE = 3
/** The most words of one scene the voice model is given at once. */
export const MAX_NARRATION_LENGTH = 5_000
