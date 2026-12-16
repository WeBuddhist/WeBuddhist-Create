import "server-only"
import { generateImage, NoImageGeneratedError } from "ai"

import { RunError } from "@/lib/script/agents/run"
import { imageModel, type PictureModel } from "@/lib/script/model"
import { CHARACTER_ROLES, type CastMember, type CharacterRole, type Look } from "@/lib/script/rules"

/* The draw agent: the one that makes pictures. It is given words (the
   style and palette the creator approved, and either one cast member or
   the prompt of one scene) and answers with one picture. A design sheet
   is the member seen from several sides with two expressions, on a plain
   ground; a frame is one scene, drawn with the sheets of the cast in it
   beside the prompt, so the characters stay as their sheets have them.
   Each call is one picture; the caller stores it (lib/cast.ts,
   lib/frames.ts) and counts it against the creator's day
   (lib/script/rules.ts, MAX_IMAGES_PER_DAY). */

export type SheetSubject = CastMember

export type Drawn = {
  bytes: Uint8Array
  mime: string
  /** What was sent, kept with the picture so a creator can see why it came out as it did. */
  prompt: string
  model: string
}

/** Shorter than DRAW_TIMEOUT_MS (lib/script/rules.ts), so a drawing that is stopped says so itself. */
export const DRAW_LIMIT_MS = 3 * 60_000

const roleLabel = (role: CharacterRole) => CHARACTER_ROLES.find((entry) => entry.key === role)?.label.toLowerCase() ?? role

/* The prompt follows the rules the pictures are drawn by: what is there,
   not what is not; counts and placements; texture, not genre; one meaning
   a sentence; nothing the story has not named. The style and the palette
   come first because they carry the look; the subject's own words follow
   as the cast agent wrote them and the creator edited them. */
export function sheetPrompt(look: Look, subject: SheetSubject): string {
  const sheet =
    subject.role === "place"
      ? `A design sheet of one place for an animated story: the place seen from the front in daylight, large, and two smaller views of it beside, one closer and one from another side, on a plain pale ground with wide margins.`
      : subject.role === "prop"
        ? `A design sheet of one object for an animated story: the object seen from the front, large, and two smaller views of it beside, one from the side and one from above, on a plain pale ground with wide margins.`
        : `A character design sheet for an animated story: one character seen three times on a plain pale ground with wide margins, standing from the front, standing from the side, and from the front again smiling, all the same height, all in the same clothes.`
  return [
    sheet,
    `Style: ${look.style}`,
    `Palette: ${look.palette}`,
    `The ${roleLabel(subject.role)}, ${subject.name}: ${subject.description}`,
    subject.features ? `The same in every view: ${subject.features}` : "",
    "The ground is empty: nothing written, no labels, no frame.",
  ]
    .filter(Boolean)
    .join("\n\n")
}

/** Draws one design sheet. Throws RunError when the model gives no picture. */
export async function drawSheet(look: Look, subject: SheetSubject, using: PictureModel = imageModel()): Promise<Drawn> {
  return draw(sheetPrompt(look, subject), [], look, using)
}

/** A sheet to show the model beside a frame's prompt. */
export type Reference = { name: string; bytes: Uint8Array }

/* The prompt of a frame: the look first, then the frames agent's words
   for the scene, then which sheet is whose, so the model knows which of
   the pictures beside the prompt shows which character. */
export function framePrompt(look: Look, scene: string, references: Reference[]): string {
  return [
    `One frame of an animated story, in the story's shape.`,
    `Style: ${look.style}`,
    `Palette: ${look.palette}`,
    scene,
    references.length > 0
      ? `The pictures given with this prompt are design sheets, in this order: ${references.map((reference, index) => `picture ${index + 1} is ${reference.name}`).join("; ")}. Draw each as its sheet shows it: the same face, clothes and features.`
      : "",
    "Nothing written in the picture: no words, letters or signs.",
  ]
    .filter(Boolean)
    .join("\n\n")
}

/** Draws one frame of a scene from the frames agent's prompt, with the sheets beside it. Throws RunError when the model gives no picture. */
export async function drawFrame(look: Look, scene: string, references: Reference[], using: PictureModel = imageModel()): Promise<Drawn> {
  return draw(
    framePrompt(look, scene, references),
    references.map((reference) => reference.bytes),
    look,
    using,
  )
}

async function draw(prompt: string, images: Uint8Array[], look: Look, using: PictureModel): Promise<Drawn> {
  try {
    const { image } = await generateImage({
      model: using.model,
      prompt: images.length > 0 ? { text: prompt, images } : prompt,
      aspectRatio: look.format,
      abortSignal: AbortSignal.timeout(DRAW_LIMIT_MS),
    })
    return { bytes: image.uint8Array, mime: image.mediaType, prompt, model: using.name }
  } catch (error) {
    if (NoImageGeneratedError.isInstance(error)) {
      throw new RunError("The picture model answered without a picture. Try again, or change the description.")
    }
    throw error
  }
}
