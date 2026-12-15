import "server-only"
import { generateText, Output } from "ai"
import { z } from "zod"

import { RunError } from "@/lib/script/agents/run"
import { scriptModel, type ScriptModel } from "@/lib/script/model"
import { withoutMarkers, type Review } from "@/lib/script/rules"

/* The review agent: fresh eyes on a finished script, when the creator
   asks for them (the `review` stage of app/api/scripts/generate). It is
   given the script and nothing else, not the request, not the brief, not
   what the writer was thinking, and it has no tools. A reader who knows
   what the story was meant to say cannot tell whether the words say it;
   this one can. It answers with the story as it understood it, which is
   the first test, then with notes, each naming a scene, a problem and a
   fix, and a verdict. It changes nothing: what to do with the notes is
   the creator's call, and a revision is a new script. */

const INSTRUCTIONS = `You review scripts for short Buddhist videos, most of them stories for children, before they are recorded and drawn. You are given the script and nothing else, on purpose: you know nothing of what the writer meant, so what you understand from the words alone is what a listener will understand.

Read it once as a listener would. Then answer:

1. The story as you understood it, in two or three sentences: who it is about, what they wanted, what changed. If you could not tell, say what was unclear.
2. Notes, each on one problem, with the scene it is in (the paragraphs are the scenes, counted from 1; a note about the whole script has no scene) and a fix the writer could make. Look for:
   - a turn that does not follow from what came before, or a character who changes without a reason the listener saw;
   - a feeling the script tells the listener to have instead of showing an event;
   - a lesson that arrives as a lecture, or is said more than once;
   - a sentence a child could not follow on one hearing, or a word they would not know;
   - the hook: does the first scene give the listener a reason to stay;
   - anything in the scene notes ([Visual: ...], [Audio: ...], [Text: ...]) that a picture could not hold or that contradicts the words;
   - anything said about a text or a teacher that sounds invented.
   Where you are not sure something is a problem, say so: a doubt is useful, a false certainty is not. Do not note what is good, and do not rewrite the script.
3. The verdict. Pass when a listener would follow the story and nothing in it contradicts itself; the notes are then improvements. Fail when the story cannot be followed, or a turn does not hold, or the lesson is missing or wrong for the tradition.

Write in the language of the script.`

const review = z.object({
  understood: z.string().describe("The story as you understood it from the script alone, in two or three sentences."),
  notes: z
    .array(
      z.object({
        scene: z.number().int().min(1).nullable().describe("The scene the note is about, counted from 1, or null for the whole script."),
        problem: z.string().describe("What is wrong, in one or two sentences."),
        fix: z.string().describe("What the writer could do about it, in one or two sentences."),
        sure: z.boolean().describe("False when you are not sure this is a problem."),
      }),
    )
    .max(12),
  verdict: z.enum(["pass", "fail"]),
})

export type ReviewInput = { title: string; body: string }

/** Reads the script with fresh eyes. Throws RunError when the model gives no review. */
export async function reviewScript(input: ReviewInput, using: ScriptModel = scriptModel()): Promise<Review> {
  const { output } = await generateText({
    model: using.model,
    instructions: INSTRUCTIONS,
    // The marks are the page's, not the listener's.
    prompt: `# ${input.title}\n\n${withoutMarkers(input.body).slice(0, 30_000)}`,
    output: Output.object({ schema: review }),
    timeout: { totalMs: 3 * 60_000 },
  }).catch((error: unknown) => {
    if (error instanceof Error && (error.name === "AI_NoObjectGeneratedError" || error.name === "AI_NoOutputGeneratedError")) {
      throw new RunError("The reviewer finished without a review. Try again.")
    }
    throw error
  })
  return { understood: output.understood.trim(), verdict: output.verdict, notes: output.notes }
}
