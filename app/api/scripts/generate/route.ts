import { after } from "next/server"
import { z } from "zod"

import { withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { modelForChoice } from "@/lib/model-keys"
import { explain, writeScript, type RunEvent } from "@/lib/script/agent"
import { parseChoice } from "@/lib/script/providers"
import { failScript, finishScript, ScriptError, startScript } from "@/lib/scripts"

/* Writes a script, and tells the page how it is going while it does.

   The answer is a stream of lines, each a JSON object (GenerateLine):
   `started` with the new script's id, then what the agent does (it
   searches, it finds, it writes), then `done` or `failed`. A request that
   is refused before anything starts (signed out, over the day's limit, a
   run already going, no key for the model asked for) is an ordinary JSON
   answer with a message instead.

   `model` says what writes it: the studio's own model, or a service the
   creator has brought a key for (ModelChoice, lib/script/providers.ts).

   The run does not depend on anyone listening. Its script exists from the
   first line, `generating`, and is finished or failed in the database
   whether or not the page is still there: a creator who closes the tab
   finds the script among their scripts. What stops a run is the server
   stopping, and then the script reads as failed after ten minutes
   (RUN_TIMEOUT_MS). */

export type GenerateLine =
  { type: "started"; id: string } | RunEvent | { type: "done"; id: string } | { type: "failed"; id: string; message: string }

const input = z.object({ prompt: z.string(), durationSeconds: z.number(), model: z.string().optional() })

export async function POST(request: Request) {
  return withUser(async (user) => {
    const { model: wanted = "studio", ...asked } = input.parse(await request.json().catch(() => null))
    const choice = parseChoice(wanted)
    if (!choice) throw new ScriptError("Choose a model from the menu under the box.")
    // Before a script is opened: a deployment with no model, or a creator with no key for the one they chose, is refused here, and no run is counted.
    const model = await modelForChoice(db(), user.id, choice)
    const id = await startScript(db(), user.id, asked)

    const encoder = new TextEncoder()
    let page!: ReadableStreamDefaultController<Uint8Array>
    let listening = true
    const say = (line: GenerateLine) => {
      if (!listening) return
      try {
        page.enqueue(encoder.encode(`${JSON.stringify(line)}\n`))
      } catch {
        listening = false
      }
    }
    const lines = new ReadableStream<Uint8Array>({
      start(controller) {
        page = controller
      },
      cancel() {
        listening = false
      },
    })
    say({ type: "started", id })

    const run = (async () => {
      try {
        const written = await writeScript(asked, say, model)
        await finishScript(db(), id, written)
        say({ type: "done", id })
      } catch (error) {
        const message = explain(error, { ownKey: model.own })
        await failScript(db(), id, message).catch((failure) => console.error("script: could not record a failed run", failure))
        say({ type: "failed", id, message })
      }
      if (listening) page.close()
    })()
    // The run outlives the response when the page goes away.
    after(() => run)

    return new Response(lines, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        // For a proxy in front that would otherwise hold the lines back.
        "X-Accel-Buffering": "no",
      },
    })
  })
}
