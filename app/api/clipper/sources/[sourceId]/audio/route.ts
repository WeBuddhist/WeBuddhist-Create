import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { openSound } from "@/lib/clipper/sources"
import { db } from "@/lib/db"

/* The sound of a source, which the creator's browser took out of the
   video: say how much is coming, and be told where to send it. It goes up
   the way any file does (app/api/media/uploads/[assetId]); ../listen then
   hands the source over to be written down. */

const body = z.object({ mime: z.string().max(100), bytes: z.number().int().positive() })

export async function POST(request: Request, ctx: RouteContext<"/api/clipper/sources/[sourceId]/audio">) {
  return withUser(async (user) => {
    const { sourceId } = await ctx.params
    return answer(await openSound(db(), user.id, z.uuid().parse(sourceId), body.parse(await request.json())))
  })
}
