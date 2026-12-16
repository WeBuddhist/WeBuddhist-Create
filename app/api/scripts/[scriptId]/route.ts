import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { getScript, type ScriptView } from "@/lib/scripts"

/* One script, for the page to ask after while it is being written: a run
   goes on without the page (see ../generate/route.ts), so a page that was
   reloaded, or opened in another tab, catches up by asking here. */

export type ScriptResponse = { script: ScriptView }

export async function GET(_request: Request, ctx: RouteContext<"/api/scripts/[scriptId]">) {
  return withUser(async (user) => {
    const { scriptId } = await ctx.params
    const id = z.uuid().safeParse(scriptId)
    const script = id.success ? await getScript(db(), user.id, id.data) : null
    // Someone else's private script and no script look the same from outside.
    if (!script) return answer({ error: "not_found" }, 404)
    return answer({ script } satisfies ScriptResponse)
  })
}
