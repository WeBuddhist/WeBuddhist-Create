import "server-only"
import { generateText, Output } from "ai"
import { z } from "zod"

import { clock, MAX_NOTE_LENGTH, PROPOSALS, sections, type Picked, type Sentence } from "@/lib/clipper/rules"
import { rolling } from "@/lib/rolling"
import { counted } from "@/lib/script/agents/run"
import { scriptModel, type ScriptModel } from "@/lib/script/model"

/* The selector agent: it reads a talk as numbered sentences and picks the
   passages worth cutting out as short clips. It has no tools.

   It is never asked for a time. It answers with the number of a passage's
   first sentence and of its last, a title, and why the passage stands
   alone; the times come from the words, in code, and so does every check
   of what it answered (lib/clipper/rules.ts, checkPicks). It is shown the
   minute each stretch begins only for its sense of pace.

   A talk of up to a quarter of an hour is read in one go. A longer one is
   read in sections of about ten minutes that overlap by one, a few at a
   time, and then one more call sees every passage picked and puts the
   best in order: a model asked for ten clips of an hour's talk in one go
   takes most of them from its first minutes. */

const STANDARDS = `# What makes a passage worth cutting out

- It makes sense to someone who has never seen the talk. Nothing in it points outside itself: no "as I said", no "this" or "that" whose meaning was given earlier, no answer whose question is missing.
- It begins where a thought begins and ends where the thought lands. Never end before a qualification that changes the meaning ("but", "unless", "this does not mean"), and never in the middle of a story or a list.
- It holds one thing: one teaching, one story, one image, one answer. A passage that says one thing clearly is better than one that touches three.
- Its opening words give a reason to keep listening: a question, a claim, the start of a story. Do not begin with greetings, housekeeping, or a speaker finding their place.
- In an interpreted talk, where two languages take turns, it stays within one language.

Leave out announcements, dedications, thanks, technical interruptions, and chanting or recitation that goes on without explanation.

These are teachings of the Dharma. Pick what is true to the talk, not what is merely striking: a line that sounds bold only because its explanation was cut off is a bad pick.`

const ANSWER = `# How to answer

For each passage give:
- first and last: the numbers of its first and last sentence, exactly as they are numbered in the talk. Whole sentences only.
- title: a short title for the clip, in the language of the talk, saying what the passage is about. No hashtags, no emoji, no quotation marks, nothing the passage does not say.
- reason: one sentence, in the language of the talk, on why this passage stands on its own.

Order them best first. Passages must not overlap. If the talk has fewer good passages than you are asked for, give fewer: a weak pick is worse than none.`

const pickSchema = z.object({
  clips: z.array(
    z.object({
      first: z.number().int().describe("The number of the passage's first sentence."),
      last: z.number().int().describe("The number of the passage's last sentence."),
      title: z.string().describe("A short title for the clip, in the language of the talk."),
      reason: z.string().describe("One sentence on why the passage stands alone, in the language of the talk."),
    }),
  ),
})

const orderSchema = z.object({
  order: z.array(z.number().int()).describe("The numbers of the passages kept, best first."),
})

export type ClipsInput = {
  /** The whole talk, numbered from 1 (lib/clipper/rules.ts, sentences). */
  sentences: Sentence[]
  /** The title the creator gave the video, if any. */
  title: string | null
  /** What the creator asked to be looked for, if anything. */
  note: string | null
  /** The longest a clip may run, in seconds. */
  longestSeconds: number
  /** How many to propose at most. */
  keep?: number
}

export type ClipsResult = { picks: Picked[]; usage: Record<string, number> }

/** How many sections are read at once. */
const SIDE_BY_SIDE = 3
/** Passages asked of each section of a long talk: more than its share, for the ranking to choose among. */
const PER_SECTION = 4

/** The sentences as the model reads them: "12 [3:40] The words." with the minute marked where it changes. */
function numbered(all: Sentence[]): string {
  let minute = -1
  return all
    .map((sentence) => {
      const now = Math.floor(sentence.start / 60_000)
      const mark = now !== minute ? ` [${clock(sentence.start)}]` : ""
      minute = now
      return `${sentence.number}${mark} ${sentence.text}`
    })
    .join("\n")
}

const seconds = (all: Sentence[]) => Math.round((all[all.length - 1].end - all[0].start) / 1000)

function asked(input: ClipsInput): string {
  const note = input.note?.trim().slice(0, MAX_NOTE_LENGTH)
  return [
    input.title?.trim() ? `The video is called: ${input.title.trim()}` : "",
    `Each passage should run between 30 and ${input.longestSeconds} seconds when spoken. A sentence of ordinary length takes about five to ten seconds; the marks in square brackets say where in the talk you are.`,
    note ? `The creator asked for this in particular; prefer passages that answer it, and never bend a passage to fit it:\n${note}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
}

const INSTRUCTIONS = `You choose the passages of a recorded Buddhist talk that are worth sharing as short clips. You are given the talk as numbered sentences. You do not rewrite anything and you do not give times: you point at sentences by number.

${STANDARDS}

${ANSWER}`

const RANKING = `You are choosing the best short clips of one recorded Buddhist talk. Passages have already been picked from each part of it; you see every one, numbered, with its words. You keep the best and put them in order.

${STANDARDS}

# How to answer

Give the numbers of the passages you keep, best first. Keep passages from different parts of the talk and on different subjects where the quality allows: ten clips that say the same thing serve nobody. Where two passages cover the same words, keep the better one only. Leave out any that does not meet the standards.`

type Usage = { inputTokens?: number; outputTokens?: number; totalTokens?: number }

/* Proposes clips of a talk, best first. Throws what the model's call
   throws when nothing at all could be read; a long talk goes on with the
   sections that answered. */
export async function proposeClips(input: ClipsInput, using: ScriptModel = scriptModel()): Promise<ClipsResult> {
  const keep = input.keep ?? PROPOSALS
  const all = input.sentences
  if (all.length === 0) return { picks: [], usage: {} }
  const total = { inputTokens: 0, outputTokens: 0, totalTokens: 0, calls: 0 }
  const spend = (usage: Usage) => {
    total.inputTokens += usage.inputTokens ?? 0
    total.outputTokens += usage.outputTokens ?? 0
    total.totalTokens += usage.totalTokens ?? 0
    total.calls++
  }

  const read = async (part: Sentence[], count: number, where: string): Promise<Picked[]> => {
    const { output, usage } = await generateText({
      model: using.model,
      instructions: INSTRUCTIONS,
      prompt: `${asked(input)}\n\n${where}\n\nPick up to ${count} passages.\n\n# The talk\n\n${numbered(part)}`,
      output: Output.object({ schema: pickSchema }),
      timeout: { totalMs: 3 * 60_000 },
    })
    spend(usage)
    const from = part[0].number
    const to = part[part.length - 1].number
    // A number from outside what it was shown is not a pick of this reading.
    return output.clips.filter((pick) => pick.first >= from && pick.last <= to && pick.first <= pick.last)
  }

  const parts = sections(all)
  if (parts.length <= 1) {
    const picks = await read(all, keep, `This is the whole talk: ${all.length} sentences, about ${Math.round(seconds(all) / 60)} minutes.`)
    return { picks, usage: counted(total) }
  }

  const candidates: Picked[] = []
  let failure: unknown
  await rolling(
    parts,
    async (part) => {
      const shown = all.slice(part.first - 1, part.last)
      try {
        const picks = await read(
          shown,
          PER_SECTION,
          `This is one part of a longer talk: sentences ${part.first} to ${part.last} of ${all.length}. Pick only from these, and only passages that are whole within them.`,
        )
        candidates.push(...picks)
      } catch (error) {
        failure = error
        console.error(`clipper: sentences ${part.first} to ${part.last} could not be read`, error)
      }
    },
    { limit: SIDE_BY_SIDE, everyMs: 60_000, stillWaiting: async () => {} },
  )
  if (candidates.length === 0) {
    if (failure) throw failure
    return { picks: [], usage: counted(total) }
  }
  // In the order of the talk, so that the same passage found by two neighbouring sections reads as a pair.
  candidates.sort((a, b) => a.first - b.first || a.last - b.last)
  if (candidates.length <= keep && parts.length <= 2) return { picks: candidates, usage: counted(total) }

  try {
    const listed = candidates
      .map((pick, index) => {
        const words = all
          .slice(pick.first - 1, pick.last)
          .map((sentence) => sentence.text)
          .join(" ")
        return `## ${index + 1}. ${pick.title} [${clock(all[pick.first - 1].start)}]\n${words}`
      })
      .join("\n\n")
    const { output, usage } = await generateText({
      model: using.model,
      instructions: RANKING,
      prompt: `${asked(input)}\n\nKeep up to ${keep} of these ${candidates.length} passages.\n\n# The passages\n\n${listed}`,
      output: Output.object({ schema: orderSchema }),
      timeout: { totalMs: 3 * 60_000 },
    })
    spend(usage)
    const seen = new Set<number>()
    const ordered = output.order.filter((number) => number >= 1 && number <= candidates.length && !seen.has(number) && seen.add(number))
    if (ordered.length > 0) return { picks: ordered.map((number) => candidates[number - 1]), usage: counted(total) }
  } catch (error) {
    // The passages are found; unranked is better than none.
    console.error("clipper: the passages could not be ranked", error)
  }
  return { picks: spread(candidates, keep), usage: counted(total) }
}

/** `keep` of the passages taken evenly through the talk, for when no ranking came back. */
function spread(candidates: Picked[], keep: number): Picked[] {
  if (candidates.length <= keep) return candidates
  return Array.from({ length: keep }, (_, index) => candidates[Math.floor((index * candidates.length) / keep)])
}
