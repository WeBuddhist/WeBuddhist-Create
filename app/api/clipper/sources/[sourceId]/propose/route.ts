import { after } from "next/server"
import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { LONGEST, MAX_NOTE_LENGTH } from "@/lib/clipper/rules"
import { proposeAgain } from "@/lib/clipper/sources"
import { runSource } from "@/lib/clipper/worker"
import { db } from "@/lib/db"
import { scriptModel } from "@/lib/script/model"

/* Proposes clips of a source again, from the transcript it has: with a
   new note on what to look for, or a different length. The source is
   `choosing` when the answer comes back and the proposing goes on after
   it. The clips the creator changed, marked or had made stay. */

const body = z.object({
  note: z
    .string()
    .max(MAX_NOTE_LENGTH * 4)
    .optional(),
  longestSeconds: z.union(LONGEST.map((seconds) => z.literal(seconds))).optional(),
})

export async function POST(request: Request, ctx: RouteContext<"/api/clipper/sources/[sourceId]/propose">) {
  return withUser(async (user) => {
    const { sourceId } = await ctx.params
    const id = z.uuid().parse(sourceId)
    const asked = body.parse((await request.json().catch(() => ({}))) ?? {})
    scriptModel()
    await proposeAgain(db(), user.id, id, asked)
    const run = runSource(db(), id)
    after(() => run)
    return answer({ ok: true }, 202)
  })
}
