import { after } from "next/server"
import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { failSheet, finishSheet, startSheet } from "@/lib/cast"
import { db } from "@/lib/db"
import { drawSheet } from "@/lib/script/agents/draw"
import { explain } from "@/lib/script/agents/run"
import { imageModel } from "@/lib/script/model"

/* Draws one member's design sheet. The member is marked drawing at once
   and the answer comes back; the drawing goes on after it (`after`), and
   the page finds the sheet by polling the script (../../../route.ts), as
   it finds a script being written. A drawing that the server loses reads
   as failed after DRAW_TIMEOUT_MS. Refused (as a JSON message) when the
   look is not approved, the member is being drawn already, the creator
   has drawn the day's pictures, or no picture model is set up. */

export async function POST(_request: Request, ctx: RouteContext<"/api/scripts/[scriptId]/characters/[characterId]/draw">) {
  return withUser(async (user) => {
    const params = await ctx.params
    const scriptId = z.uuid().parse(params.scriptId)
    const characterId = z.uuid().parse(params.characterId)
    // Before the member is marked: a deployment with no picture model is refused here.
    const model = imageModel()
    const job = await startSheet(db(), user.id, scriptId, characterId)

    const run = (async () => {
      try {
        const drawn = await drawSheet(job.look, job.subject, model)
        await finishSheet(db(), user.id, characterId, {
          bytes: drawn.bytes,
          mime: drawn.mime,
          filename: `${job.subject.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase() || "sheet"}.${drawn.mime.split("/")[1] ?? "png"}`,
        })
      } catch (error) {
        const message = explain(error)
          .replace(/^Writing took too long/, "Drawing took too long")
          .replace(/while writing the script/, "while drawing")
        await failSheet(db(), characterId, message).catch((failure) => console.error("cast: could not record a failed drawing", failure))
      }
    })()
    after(() => run)

    return answer({ ok: true, characterId }, 202)
  })
}
