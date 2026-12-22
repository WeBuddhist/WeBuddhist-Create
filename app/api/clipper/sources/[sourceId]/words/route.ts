import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import type { Word } from "@/lib/clipper/rules"
import { wordsOfSource } from "@/lib/clipper/sources"
import { db } from "@/lib/db"

/* What was heard in a source: every word with its times. Asked for once
   by the source's page, apart from the source itself, because an hour of
   talk is some ten thousand words and the page asks after the source
   every few seconds while it waits. */

export type WordsResponse = { words: Word[] }

export async function GET(_request: Request, ctx: RouteContext<"/api/clipper/sources/[sourceId]/words">) {
  return withUser(async (user) => {
    const { sourceId } = await ctx.params
    const id = z.uuid().safeParse(sourceId)
    const words = id.success ? await wordsOfSource(db(), user.id, id.data) : null
    if (!words) return answer({ error: "not_found" }, 404)
    return answer({ words } satisfies WordsResponse)
  })
}
