import { after } from "next/server"
import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { referenceSheets } from "@/lib/frames"
import { drawFrame } from "@/lib/script/agents/draw"
import { writeFramePrompt } from "@/lib/script/agents/frames"
import { explain } from "@/lib/script/agents/run"
import { imageModel, scriptModel } from "@/lib/script/model"
import { MAX_COVER_NOTES } from "@/lib/storybook/rules"
import { failCover, finishCover, startCover } from "@/lib/storybooks"

/* Draws a new picture for a storybook's cover, the way a frame is drawn
   (app/api/scripts/[scriptId]/frames): the book is marked at once and the
   answer comes back, the drawing goes on after it, and the page finds the
   picture by polling the book. Refused (as a JSON message) when one is
   being drawn already, the story the book was made from is gone, the
   creator has drawn the day's pictures, or no model is set up. */

const request = z.object({ notes: z.string().max(MAX_COVER_NOTES).default("") })

export async function POST(req: Request, ctx: RouteContext<"/api/storybooks/[bookId]/cover">) {
  return withUser(async (user) => {
    const { bookId } = await ctx.params
    const id = z.uuid().parse(bookId)
    const { notes } = request.parse((await req.json().catch(() => ({}))) ?? {})
    // Before the book is marked: a deployment missing a model is refused here.
    const writer = scriptModel()
    const painter = imageModel()
    const job = await startCover(db(), user.id, id, notes)

    const run = (async () => {
      try {
        const prompt = await writeFramePrompt({ scene: job.scene, look: job.look, cast: job.cast }, writer)
        const drawn = await drawFrame(job.look, prompt, await referenceSheets(job), painter)
        await finishCover(db(), user.id, id, {
          bytes: drawn.bytes,
          mime: drawn.mime,
          filename: `cover.${drawn.mime.split("/")[1] ?? "png"}`,
        })
      } catch (error) {
        const message = explain(error)
          .replace(/^Writing took too long/, "Drawing took too long")
          .replace(/while writing the script/, "while drawing")
        await failCover(db(), user.id, id, message).catch((failure) =>
          console.error("storybooks: could not record a failed drawing", failure),
        )
      }
    })()
    after(() => run)

    return answer({ ok: true }, 202)
  })
}
