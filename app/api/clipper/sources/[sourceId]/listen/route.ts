import { after } from "next/server"
import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { startListening } from "@/lib/clipper/sources"
import { runSource } from "@/lib/clipper/worker"
import { db } from "@/lib/db"
import { scriptModel, transcriber } from "@/lib/script/model"

/* Hands a source over once its sound has arrived: it is `listening` when
   the answer comes back, and the writing down and the proposing go on
   after it (`after`; lib/clipper/worker.ts). The page finds out how it
   went by asking after the source. Also how a source that could not be
   written down is tried again. */

export async function POST(_request: Request, ctx: RouteContext<"/api/clipper/sources/[sourceId]/listen">) {
  return withUser(async (user) => {
    const { sourceId } = await ctx.params
    const id = z.uuid().parse(sourceId)
    // Before the source is handed over: a deployment missing either model is refused here.
    transcriber()
    scriptModel()
    await startListening(db(), user.id, id)
    const run = runSource(db(), id)
    after(() => run)
    return answer({ ok: true }, 202)
  })
}
