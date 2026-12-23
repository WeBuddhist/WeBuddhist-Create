import { after } from "next/server"
import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import type { SourceView } from "@/lib/clipper/rules"
import { getSource, hasDueStep } from "@/lib/clipper/sources"
import { runSource } from "@/lib/clipper/worker"
import { db } from "@/lib/db"

/* One source, for its page to ask after while the video is being written
   down and clips are proposed: that work goes on without the page
   (lib/clipper/worker.ts), so the page catches up by asking here.

   Asking also gives the work a push. A step waiting to be tried again, or
   left by a server that restarted, is taken up after the answer has
   gone; where the worker's clock runs it would be found anyway, and where
   it does not (a laptop) the page that is watching is what finds it. The
   lease on the step keeps this from doing anything twice. */

export type SourceResponse = { source: SourceView }

export async function GET(_request: Request, ctx: RouteContext<"/api/clipper/sources/[sourceId]">) {
  return withUser(async (user) => {
    const { sourceId } = await ctx.params
    const id = z.uuid().safeParse(sourceId)
    const source = id.success ? await getSource(db(), user.id, id.data) : null
    // Someone else's video and no video look the same from outside.
    if (!source) return answer({ error: "not_found" }, 404)
    if ((source.status === "listening" || source.status === "choosing") && (await hasDueStep(db(), user.id, source.id))) {
      const run = runSource(db(), source.id)
      after(() => run)
    }
    return answer({ source } satisfies SourceResponse)
  })
}
