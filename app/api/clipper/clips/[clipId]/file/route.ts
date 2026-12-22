import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { openClipFile } from "@/lib/clipper/clips"
import { db } from "@/lib/db"

/* The video of a clip, which the creator's browser has just made: say how
   large it is, and be told where to send it. It goes up the way any file
   does (app/api/media/uploads/[assetId]), and `keepClipFileAction` then
   ties it to its clip. */

const body = z.object({
  bytes: z.number().int().positive(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  durationMs: z.number().positive().optional(),
})

export async function POST(request: Request, ctx: RouteContext<"/api/clipper/clips/[clipId]/file">) {
  return withUser(async (user) => {
    const { clipId } = await ctx.params
    return answer(await openClipFile(db(), user.id, z.uuid().parse(clipId), body.parse(await request.json())))
  })
}
