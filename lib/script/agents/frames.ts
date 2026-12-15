import "server-only"
import { generateText, Output } from "ai"
import { z } from "zod"

import { scriptModel, type ScriptModel } from "@/lib/script/model"
import { MAX_FRAME_PROMPT_LENGTH, plainText, type CastMember, type Look } from "@/lib/script/rules"

/* The frames agent: it writes the words one picture of one scene is
   drawn from. A scene's visual direction was written for a reader; a
   picture model needs it as a prompt that follows the rules pictures are
   drawn by, with the cast named as their sheets show them. The agent is
   given the scene (its direction, its words, its on-screen text), the
   look, and the members of the cast that are in the scene, and answers
   with the prompt. It has no tools, and it draws nothing: the draw agent
   draws from what it wrote, with the sheets beside it. */

const INSTRUCTIONS = `You write the prompt a picture model draws one frame of an animated story from. You are given the scene as the writer set it down (what is on screen, the words spoken over it, any text written on screen), the look of the story, and the characters, props and places in the scene, each as described on its design sheet. The design sheets themselves are shown to the picture model beside your prompt, so you need not describe a character fully: name it as the sheet names it and say what it does and where it is.

Write one paragraph, under 150 words, in English, in this order:

1. The shot: what the frame shows, in one sentence, and from where (eye level, from above, close, wide).
2. Who and what is in it, each named as on its sheet, with where it is in the frame ("left of frame", "in the centre, facing right") and what it is doing, one action each.
3. The place and the light, as the scene has them.
4. The mood, through what is seen, not through adjectives about feeling.

Rules:
- Say what is there, not what is not. Give counts ("two trees"). Describe texture and light rather than naming a genre.
- One meaning per sentence. Name only what the scene has; invent nothing the story does not have.
- Nothing written in the picture: no words, letters, signs or captions, even if the scene has text on screen (that is laid over the picture later).
- Leave out what pictures do badly: crowds, mirrors, hands holding small things, several actions by one character.
- Do not repeat the style or the palette; they are given to the model with your prompt.`

const output = z.object({
  prompt: z.string().trim().min(1).max(MAX_FRAME_PROMPT_LENGTH).describe("The paragraph the frame is drawn from."),
})

export type FrameInput = {
  scene: { index: number; visual: string | null; narration: string; text: string | null }
  look: Look
  /** The cast members in the scene. */
  cast: CastMember[]
}

/** Writes the prompt one frame is drawn from. Throws when the model gives none. */
export async function writeFramePrompt(input: FrameInput, using: ScriptModel = scriptModel()): Promise<string> {
  const cast =
    input.cast.length === 0
      ? "Nobody from the cast is in this scene."
      : input.cast
          .map(
            (member) =>
              `- ${member.name} (${member.role}): ${member.description}${member.features ? ` The same in every picture: ${member.features}` : ""}`,
          )
          .join("\n")
  const prompt = [
    `# Scene ${input.scene.index}`,
    `On screen: ${input.scene.visual ?? "(the writer gave no direction; draw what the words describe)"}`,
    `The words spoken over it: ${plainText(input.scene.narration).replace(/\s+/g, " ")}`,
    input.scene.text ? `Text laid over the picture later (do not draw it): ${input.scene.text}` : "",
    `# The look\n\nStyle: ${input.look.style}\nPalette: ${input.look.palette}\nShape: ${input.look.format}`,
    `# In the scene\n\n${cast}`,
  ]
    .filter(Boolean)
    .join("\n\n")
  const result = await generateText({
    model: using.model,
    instructions: INSTRUCTIONS,
    prompt,
    output: Output.object({ schema: output }),
    timeout: { totalMs: 2 * 60_000 },
  })
  return result.output.prompt
}
