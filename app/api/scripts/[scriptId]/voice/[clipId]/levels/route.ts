import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { clipLevels } from "@/lib/voice"

/* How loud a clip is along its length, for the player to draw its wave.
   A clip's sound never changes (recording a scene again makes another
   clip), so the browser asks once and keeps the answer. */

export type LevelsResponse = { levels: number[] }

export async function GET(_request: Request, ctx: RouteContext<"/api/scripts/[scriptId]/voice/[clipId]/levels">) {
  return withUser(async (user) => {
    const params = await ctx.params
    const scriptId = z.uuid().parse(params.scriptId)
    const clipId = z.uuid().parse(params.clipId)
    const levels = await clipLevels(db(), user.id, scriptId, clipId)
    if (!levels) return answer({ error: "not_found" }, 404)
    return Response.json({ levels } satisfies LevelsResponse, {
      headers: { "Cache-Control": "private, max-age=31536000, immutable" },
    })
  })
}
