import "server-only"
import { generateText, isStepCount, Output } from "ai"

import { isLibraryConfigured } from "@/lib/library/search"
import { libraryTool, LIBRARY_INSTRUCTIONS, openShelf, shelfAsText, sourcesOf } from "@/lib/script/agents/library-tool"
import { counted, MAX_SEARCHES, MAX_STEPS, RUN_LIMIT_MS, RunError, SEARCH_LIMIT_MS, type RunEvent } from "@/lib/script/agents/run"
import { scriptModel, type ScriptModel } from "@/lib/script/model"
import { briefSchema, durationLabel, type Brief, type ScriptSource } from "@/lib/script/rules"

/* The story agent: the first stage of a story, before a word of the script
   is written. It takes the creator's idea and the length, may read the
   library for the teaching behind it, and answers with a brief: what the
   story means in one sentence, who it is about and what they want, where
   it happens, the six beats, and the teaching (lib/script/rules.ts,
   `Brief`). The creator reads and edits the brief before anything is
   written from it, because a story fixed here costs a sentence, and the
   same story fixed after the script, the images and the voice costs all
   of them again. */

const INSTRUCTIONS = `You develop stories for Buddhist content creators, most of them stories for children: short videos in which a character wants something, meets what stands in the way, and comes out changed. The creator gives you an idea and how long the finished video should run. You answer with the plan of the story, not the story itself: a writer takes your plan and writes the words.

# The library

${LIBRARY_INSTRUCTIONS}

Search when the story rests on a teaching, a figure or a text, so the writer has the passage in front of them; one or two searches is usually enough. A story that teaches kindness needs no passage; a story about what the Buddha said about kindness does.

# What a story of ours is

- It means one thing, which you can say in one sentence. Everything in the story serves that sentence.
- It has a main character with a want. The listener should know within the first scene who it is about and what they are after. A child, an animal, a novice monk, a shopkeeper: someone a child can stand beside.
- It holds together on its own terms. A miracle is fine in a jataka; a character who is kind in one scene and cruel in the next for no reason is not. Every turn follows from what came before.
- Its emotion comes from events, not from telling the listener how to feel. Something happens, the character does something about it, others react, in that order.
- It is told in six beats, in this order, and every beat is present:
  Hook: the first image or moment, the strongest you have, which makes the listener stay.
  Conflict: what goes wrong, or what the character wants and cannot have.
  Journey: what they try, and what it costs them. In a short story this is one or two attempts.
  Turning point: the moment something is seen differently. Often where the teaching enters, through a person, a memory or an event, never a lecture.
  Transformation: the character changed, shown in what they do now, not said.
  Lesson: what the listener carries away, said once and lightly, in words a child would keep.
- Its lesson is Buddhist, and true to the tradition. If the creator names a school or a teacher, stay with it. Do not invent stories, dates or sayings of real teachers.
- Its world can be drawn. Picture each beat as a scene a picture could hold: one place, one or two characters, a clear action. Avoid what pictures do badly: crowds, mirrors, writing that must be read, hands holding small things, several actions at once.

# The length

The video's length tells you how much story fits. Two minutes is about six scenes, one for each beat; five minutes is twelve or more, and the journey and the turning point can breathe. Plan what fits and no more.

# The brief

Answer in the language of the creator's request, unless they ask for another. Each beat is a short paragraph of what happens, in plain words: two to four sentences for a short story, more for a long one. The teaching names the idea and, where you searched, the text it comes from. Do not write the story's words, the dialogue or the narration; that is the writer's work.`

export type BriefInput = {
  prompt: string
  durationSeconds: number
  /** A passage the creator chose in the Library tool to build the story on, read again from the library. It is p1. */
  passage?: ScriptSource | null
}

export type BriefResult = {
  brief: Brief
  /** The passages the agent read, for the writer to start with under the same keys. */
  passages: ScriptSource[]
  model: string
  usage: Record<string, number>
}

/** Plans the story `input` asks for. Throws RunError (or ModelNotConfigured) when there is no brief to return. */
export async function writeBrief(
  input: BriefInput,
  emit: (event: RunEvent) => void = () => {},
  using: ScriptModel = scriptModel(),
): Promise<BriefResult> {
  const shelf = openShelf(input.passage ? [{ ...input.passage, key: "p1" }] : [])
  const library = isLibraryConfigured()
  const search = libraryTool(shelf, emit, "Plan the story with what you have.")

  const request = [
    `The creator's idea:\n${input.prompt}`,
    `The finished video will run ${durationLabel(input.durationSeconds)}.`,
    input.passage
      ? `The creator chose this passage from the WeBuddhist library to build the story on. The story's teaching comes from it; cite it as p1, and search only if the story needs more.\n\n${shelfAsText(shelf)}`
      : "",
    library ? "" : "The library cannot be searched today, so plan the story without a passage from the texts.",
  ]
    .filter(Boolean)
    .join("\n\n")

  const run = await generateText({
    model: using.model,
    instructions: INSTRUCTIONS,
    prompt: request,
    tools: library ? { search_library: search } : {},
    stopWhen: isStepCount(MAX_STEPS),
    // The last round, and any round after the last search, is for the brief.
    prepareStep: ({ stepNumber }) =>
      library && (stepNumber >= MAX_STEPS - 1 || shelf.searches >= MAX_SEARCHES) ? { toolChoice: "none" } : undefined,
    output: Output.object({ schema: briefSchema }),
    timeout: { totalMs: RUN_LIMIT_MS, toolMs: SEARCH_LIMIT_MS },
  }).catch((error: unknown) => {
    // The model's answer was not a brief: for the creator, the same as no answer.
    if (error instanceof Error && (error.name === "AI_NoObjectGeneratedError" || error.name === "AI_NoOutputGeneratedError")) {
      throw new RunError("The model finished without planning the story. Try again.")
    }
    throw error
  })

  if (run.finishReason === "content-filter") {
    throw new RunError("The AI service declined to plan this story. Try wording the idea differently.")
  }

  return {
    brief: run.output,
    passages: sourcesOf(shelf),
    model: using.name,
    usage: counted({
      inputTokens: run.totalUsage.inputTokens,
      outputTokens: run.totalUsage.outputTokens,
      searches: shelf.searches,
      passagesFound: shelf.passages.size,
    }),
  }
}
