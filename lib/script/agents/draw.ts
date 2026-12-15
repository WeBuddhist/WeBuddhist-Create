import "server-only"
import { generateImage, NoImageGeneratedError } from "ai"

import { RunError } from "@/lib/script/agents/run"
import { imageModel, type PictureModel } from "@/lib/script/model"
import { CHARACTER_ROLES, type CastMember, type CharacterRole, type Look } from "@/lib/script/rules"

/* The draw agent: the one that makes pictures. It is given words (the
   style and palette the creator approved, and one cast member) and
   answers with one picture, a design sheet: the member seen from several
   sides with two expressions, on a plain ground, which every later
   picture of the story is drawn with beside it, so the character stays
   the same. Each call is one picture; the caller stores it (lib/cast.ts)
   and counts it against the creator's day (lib/script/rules.ts,
   MAX_IMAGES_PER_DAY). */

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
  const prompt = sheetPrompt(look, subject)
  try {
    const { image } = await generateImage({
      model: using.model,
      prompt,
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
