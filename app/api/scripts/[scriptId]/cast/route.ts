import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { proposeCast } from "@/lib/cast"
import { charge, refundQuietly } from "@/lib/credits"
import { db } from "@/lib/db"
import { castStory } from "@/lib/script/agents/cast"
import { explain } from "@/lib/script/agents/run"
import { scriptModel } from "@/lib/script/model"
import { getScript, ScriptError, type ScriptView } from "@/lib/scripts"

/* Proposes the look of a finished script: the cast agent reads the plan
   and the script and answers with a style, a palette and the cast, which
   replace whatever the look held (lib/cast.ts). The creator edits the
   proposal on the script's page and approves it there. Nothing is drawn
   here. The answer is the script as it now stands, in the same shape the
   page polls for; a refusal (not the creator's script, not finished, the
   look approved already, no model, too few credits) is a JSON message.

   A proposal takes its credits as it is asked for, and they come back if
   nothing was proposed. It has no row of its own, so the spend is kept
   under an id made here. */

export type CastResponse = { script: ScriptView }

export async function POST(_request: Request, ctx: RouteContext<"/api/scripts/[scriptId]/cast">) {
  return withUser(async (user) => {
    const { scriptId } = await ctx.params
    const id = z.uuid().parse(scriptId)
    const model = scriptModel()
    const script = await getScript(db(), user.id, id)
    if (!script || !script.mine) return answer({ error: "not_found" }, 404)
    if (script.status !== "ready") throw new ScriptError("The look comes after the script: wait for the script to be written.")
    if (script.look.approvedAt) throw new ScriptError("The look is approved. Reopen it to propose another.")
    if (!script.brief) throw new ScriptError("This script has no plan, so the look cannot be proposed from one. Write the cast by hand.")

    const spend = crypto.randomUUID()
    await charge(db(), user.id, [{ what: "look", ref: spend }])
    let proposal
    try {
      proposal = await castStory({ brief: script.brief, title: script.title, body: script.body }, model)
    } catch (error) {
      await refundQuietly(db(), spend)
      return answer({ error: "failed", message: explain(error) }, 502)
    }
    try {
      await proposeCast(db(), user.id, id, proposal)
    } catch (error) {
      await refundQuietly(db(), spend)
      throw error
    }
    const now = await getScript(db(), user.id, id)
    if (!now) return answer({ error: "not_found" }, 404)
    return answer({ script: now } satisfies CastResponse)
  })
}
