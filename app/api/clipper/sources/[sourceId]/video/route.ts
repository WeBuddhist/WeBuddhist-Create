import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { reopenVideo } from "@/lib/clipper/sources"
import { db } from "@/lib/db"

/* The video of a source again, when its first upload never finished (a
   closed tab, a lost connection): say what is coming, and be told where
   to send it. What was heard and the clips stay as they are. */

const measure = z.number().finite().positive().max(1e9).nullish()
const body = z.object({
  filename: z.string().max(500),
  mime: z.string().max(100),
  bytes: z.number().int().positive(),
  width: measure,
  height: measure,
  durationMs: measure,
})

export async function POST(request: Request, ctx: RouteContext<"/api/clipper/sources/[sourceId]/video">) {
  return withUser(async (user) => {
    const { sourceId } = await ctx.params
    return answer(await reopenVideo(db(), user.id, z.uuid().parse(sourceId), body.parse(await request.json())))
  })
}
