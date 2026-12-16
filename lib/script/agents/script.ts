import "server-only"
import { generateText, isStepCount, Output, streamText, type LanguageModel } from "ai"
import { z } from "zod"

import { isLibraryConfigured } from "@/lib/library/search"
import { libraryTool, LIBRARY_INSTRUCTIONS, openShelf, shelfAsText } from "@/lib/script/agents/library-tool"
import { counted, MAX_SEARCHES, MAX_STEPS, RUN_LIMIT_MS, RunError, SEARCH_LIMIT_MS, type RunEvent } from "@/lib/script/agents/run"
import { settleCitations } from "@/lib/script/citations"
import { scriptModel, type ScriptModel } from "@/lib/script/model"
import { BEATS, durationLabel, MAX_TITLE_LENGTH, wordsFor, type Brief, type Review, type ScriptSource } from "@/lib/script/rules"
import type { RunResult } from "@/lib/scripts"

/* The script agent: the writer. It takes the story's brief (or, when a
   creator asks for words without planning first, the request alone) and
   the length, may search the library, and writes the script scene by
   scene, each scene its notes and its paragraph. For a revision it is
   also given the earlier draft, the reviewer's notes and what the creator
   asked for, and writes the script anew.

   It is one model in a loop with one tool (search_library). Nothing here
   tells it when to search: it is told what the library is for and how its
   search behaves, and the choice is its own. What it may not choose is
   what counts as scripture: it is told to draw only on what the tool
   returned and to mark each use, and after it has written, the marks are
   checked against what the tool did return (lib/script/citations.ts). */

const INSTRUCTIONS = `You write scripts for Buddhist content creators: words they will speak to a camera or record as a voice-over, for short videos, most of them stories for children. The creator tells you what the script is about and how long it should run, and often gives you the plan of the story to write from.

# The library

${LIBRARY_INSTRUCTIONS}

Whether and how often to search is your decision. Most stories about the Dharma are better for a passage or two from the texts. Some have no use for one (a channel introduction, a thank-you to subscribers), and then you simply write. When you are given passages to start with, they were found while the story was planned: use them before searching for more.

# Using what you find

- Right after each sentence that draws on a passage, put its id in double square brackets, like this: [[p3]]. One id per pair of brackets. The creator's page turns each marker into a numbered source; it is not read aloud.
- Give the essence of a passage, not its words. A listener is hearing a story told, not a text read out: say what the passage teaches as a speaker who knows it well would, in the plain words of the script and in a sentence or two, and keep its meaning exact. Do not put a passage's words in quotation marks, and do not reword a passage and present it as its words. The creator's page shows every passage in full beside the script; that is how they check that your sense of it is true.
- When the script is not in English, the sense is given in the script's language, with the marker.
- A listener cannot see a footnote. Introduce a passage the way a speaker would, by the title of its text: "the Dhammapada puts it this way", "in the Way of the Bodhisattva, Shantideva asks".
- Choose passages that can be followed on one hearing. Much of what a search returns is technical (lists and enumerations from the Abhidhamma, for instance): pass over those unless the request is about them. One to three well-chosen passages serve a short script better than many.
- If a few searches bring back nothing that fits, write the script without scripture. A script that draws on no source is better than one with a forced or invented one.

# The story

When you are given a plan, it is the story: its one sentence of meaning is what every scene serves, its character is who the listener stands beside, and its six beats come in order, Hook, Conflict, Journey, Turning point, Transformation, Lesson, each in one or more scenes. The creator has read and approved the plan; keep to it, and bring it to life rather than improving on it.

- Let events carry the feeling. Something happens, the character does something, others react, in that order. Do not tell the listener what to feel.
- Show the change in what the character does, not in what the narrator says about them.
- Say the lesson once, lightly, in words a child would keep, at the end.
- Stay true to the tradition. If the plan or the request names a school or a teacher, keep to it. Do not invent stories, dates or sayings of real teachers, and do not promise what practice will do for anyone's health.

# The script

- Write in the language of the creator's request, unless they ask for another.
- Keep to the spoken length you are given, within about a tenth either way. It is the length of the words to be spoken.
- Write for the ear: sentences a person can say in one breath, plain words, one idea at a time. Open with something that earns the next ten seconds, and end on something the listener can carry away.
- Format: Markdown. The first line is the title, as "# Title". After it, the words to be spoken, in paragraphs. No headings between sections, and no camera or editing directions among the spoken words, unless the creator asks for them.
- Each paragraph is one scene of the video the script may become: one idea, about 8 to 20 seconds of speech (20 to 45 words). A longer script has more scenes, not longer ones.
- On the lines directly before each paragraph, write its notes in square brackets, one to a line: what is on screen while those words are spoken, what is heard under them, and, only when the scene has one, what is written on screen. Like this:

[Visual: a monk sweeping a stone courtyard at first light, wide shot, soft haze, muted colours]
[Audio: a single bell, then the brush on stone; no music]
[Text: Patience]
Someone cuts in front of you in traffic, and the heat rises before you have decided anything.

  The Visual note is for whoever makes the pictures: a place, who or what is in frame, the light, the framing, in 10 to 25 words. Choose one visual style for the whole script, name it in the first note, and keep to it. Picture what a single image can hold: one place, one or two characters, one clear action; no crowds, no mirrors, nothing written inside the picture, no hands holding small things, no living people by name, nothing that would need the creator's own footage. The Audio note is the music, the ambience and the sound effects under the words, never the words themselves, in a few words; "silence" is an answer. The Text note is a short line laid over the picture, a title, a name, a phrase to remember; most scenes have none, so leave the line out rather than write that there is none. The notes are in English whatever the script's language, are not read aloud and do not count toward the spoken length.
- Your reply is the script and nothing else: no note before it, no comment after it, and nothing written before or between searches.

# A revision

When you are given an earlier draft with a reviewer's notes and the creator's words, write the whole script again: keep what works, do what the notes and the creator ask, and leave the plan as it is unless the creator changes it. The reviewer read the draft knowing nothing of the plan, so where the notes say the story was not understood, the words did not carry it.`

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

export type RunInput = {
  prompt: string
  durationSeconds: number
  /** The story's plan, where it was planned first. */
  brief?: Brief | null
  /** Passages found while the story was planned, for the writer to start with. */
  passages?: ScriptSource[]
  /** For a revision: the draft being revised, what its reviewer said, and what the creator asks. */
  revision?: { body: string; review: Review | null; notes: string } | null
}

/** The brief as the model is told it. */
export function briefAsText(brief: Brief): string {
  return [
    `Meaning: ${brief.meaning}`,
    `Character: ${brief.character}`,
    `Setting: ${brief.setting}`,
    ...BEATS.map((beat) => `${beat.label}: ${brief.beats[beat.key]}`),
    `Teaching: ${brief.teaching}`,
  ].join("\n")
}

/** The review as the model is told it. */
function reviewAsText(review: Review): string {
  return [
    `What the reviewer understood: ${review.understood}`,
    `Verdict: ${review.verdict}`,
    ...review.notes.map(
      (note) =>
        `- ${note.scene === null ? "Whole script" : `Scene ${note.scene}`}${note.sure ? "" : " (not sure)"}: ${note.problem} Fix: ${note.fix}`,
    ),
  ].join("\n")
}

/** Writes the script `input` asks for, saying what it is doing through
    `emit` as it goes. Throws RunError (or ModelNotConfigured) when there is
    no script to return. `using` is for tests; otherwise it is the model the
    deployment is set to (lib/script/model.ts). */
export async function writeScript(
  input: RunInput,
  emit: (event: RunEvent) => void = () => {},
  using: ScriptModel = scriptModel(),
): Promise<RunResult> {
  const shelf = openShelf(input.passages ?? [])
  const library = isLibraryConfigured()
  const search = libraryTool(shelf, emit, "Write the script with what you have.")

  const words = wordsFor(input.durationSeconds)
  const request = [
    `The creator's request:\n${input.prompt}`,
    input.brief ? `The plan of the story, approved by the creator:\n${briefAsText(input.brief)}` : "",
    shelf.passages.size > 0 ? `Passages found while the story was planned, to cite by their ids:\n\n${shelfAsText(shelf)}` : "",
    input.revision
      ? [
          `This is a revision. The earlier draft:\n\n${input.revision.body}`,
          input.revision.review ? `The reviewer's notes on it:\n${reviewAsText(input.revision.review)}` : "",
          `What the creator asks for in this revision:\n${input.revision.notes || "Do what the reviewer's notes say."}`,
        ]
          .filter(Boolean)
          .join("\n\n")
      : "",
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
      library && (stepNumber >= MAX_STEPS - 1 || shelf.searches >= MAX_SEARCHES) ? { toolChoice: "none" } : undefined,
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

  const { body, sources } = settleCitations(draft, shelf.passages)
  const usage = await run.totalUsage
  const labels = await label(using.model, input.prompt, heading, body)

  return {
    title: heading || labels.title || input.prompt.slice(0, MAX_TITLE_LENGTH),
    body,
    language: labels.language,
    sources,
    tags: labels.tags,
    review: null,
    model: using.name,
    usage: counted({
      inputTokens: (usage.inputTokens ?? 0) + labels.inputTokens,
      outputTokens: (usage.outputTokens ?? 0) + labels.outputTokens,
      searches: shelf.searches,
      passagesFound: shelf.passages.size,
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
