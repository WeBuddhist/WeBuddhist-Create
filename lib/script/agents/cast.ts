import "server-only"
import { generateText, Output } from "ai"

import { scriptModel, type ScriptModel } from "@/lib/script/model"
import { castSchema, withoutMarkers, type Brief, type CastProposal } from "@/lib/script/rules"

/* The cast agent: the first stage after the script, and the last in words
   before anything is drawn. It reads the brief and the script and
   proposes the look of the pictures: a style (medium, texture, line and
   light, in words a picture model follows), a palette, and the cast: each
   character, and each prop and place that recurs, with its appearance in
   words and the features that must stay the same from one picture to the
   next. It has no tools. The creator edits the proposal and approves the
   look (lib/scripts.ts); only then is anything drawn, because a wrong
   face fixed here costs a sentence, and fixed after the sheets and the
   frames costs every picture again. */

const INSTRUCTIONS = `You are the art director of short animated Buddhist stories, most of them for children. A writer has finished the script; a picture model will draw one design sheet for each character and then one picture for each scene, with the sheets beside it. Your work is the words those pictures are drawn from. You never draw; you describe, so that the same character comes out the same every time.

# The style

One paragraph on how every picture is made: the medium and its texture (gouache on rough paper, cut paper, soft pencil and watercolour, flat ink with grain), the line, the light, how much detail there is, the level of stylisation of faces and bodies. Describe the texture and the marks rather than naming a genre ("cartoon", "anime", "Pixar" say little to a picture model and may not be used). The style suits the story's place and time and the age of its listeners, and it stays modest: these are stories of the Dharma, not spectacle.

# The palette

The colours the pictures keep to: five or six, named as a painter would ("ochre", "dusty rose", "deep indigo"), and what each is mostly for (skies, robes, earth, the one accent colour). A palette makes the pictures of one story belong together.

# The cast

Every character who appears, then every prop and place that comes back in more than one scene (a bowl, a mala, a tree, a monastery gate). Leave out what appears once. Order by importance. For each:

- name: as the script names it, or a short description if it has none ("the old farmer").
- role: character, prop or place.
- description: how it looks, in one paragraph, concrete enough to be drawn from alone: age, build, face, hair, clothing with its colours, posture, expression at rest. For a place: what is there, what it is made of, the light. Describe only what is seen; say nothing of character or history.
- features: the three to six things that must be the same in every picture, each one placed where it is: "a mala of dark wooden beads on the left wrist", "a patch of lighter cloth on the right knee of the robe", "two front teeth that show when smiling". A picture model keeps what is placed and forgets what is not. Keep features symmetric or placed on one named side, never "one eye larger". Avoid writing that must be read, mirrors, and many small objects.

# How to write for a picture model

Say what is there, not what is not: "bare feet" rather than "no shoes". Give counts: "three steps", "two trees". Describe texture instead of naming a style. One meaning per sentence. Name only what the story has; invent no detail the script would contradict.

Write in English whatever the language of the script, because the picture model reads English best; keep names as the script has them.`

export type CastInput = { brief: Brief; title: string; body: string }

/** Proposes the look and the cast of a finished script. Throws when the model gives none. */
export async function castStory(input: CastInput, using: ScriptModel = scriptModel()): Promise<CastProposal> {
  const { beats } = input.brief
  const plan = [
    `Meaning: ${input.brief.meaning}`,
    `Main character: ${input.brief.character}`,
    `Setting: ${input.brief.setting}`,
    `Beats: ${beats.hook} ${beats.conflict} ${beats.journey} ${beats.turningPoint} ${beats.transformation} ${beats.lesson}`,
  ].join("\n")
  const { output } = await generateText({
    model: using.model,
    instructions: INSTRUCTIONS,
    // The marks are the page's; the pictures have no use for them.
    prompt: `# The plan\n\n${plan}\n\n# The script\n\n# ${input.title}\n\n${withoutMarkers(input.body).slice(0, 30_000)}`,
    output: Output.object({ schema: castSchema }),
    timeout: { totalMs: 3 * 60_000 },
  })
  return output
}
