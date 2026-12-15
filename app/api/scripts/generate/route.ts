import { after } from "next/server"
import { z } from "zod"

import { withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { explain, writeScript, type RunEvent } from "@/lib/script/agent"
import { scriptModel } from "@/lib/script/model"
import { failScript, finishScript, startScript } from "@/lib/scripts"

/* Writes a script, and tells the page how it is going while it does.

   The answer is a stream of lines, each a JSON object (GenerateLine):
   `started` with the new script's id, then what the agent does (it
   searches, it finds, it writes), then `done` or `failed`. A request that
   is refused before anything starts (signed out, over the day's limit, a
   run already going, no model set up) is an ordinary JSON answer with a
   message instead.

   The run does not depend on anyone listening. Its script exists from the
   first line, `generating`, and is finished or failed in the database
   whether or not the page is still there: a creator who closes the tab
   finds the script among their scripts. What stops a run is the server
   stopping, and then the script reads as failed after ten minutes
   (RUN_TIMEOUT_MS). */

export type GenerateLine =
  { type: "started"; id: string } | RunEvent | { type: "done"; id: string } | { type: "failed"; id: string; message: string }

const input = z.object({ prompt: z.string(), durationSeconds: z.number() })

export async function POST(request: Request) {
  return withUser(async (user) => {
    const asked = input.parse(await request.json().catch(() => null))
    // Before a script is opened: a deployment with no model is refused here, and no run is counted.
    const model = scriptModel()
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
        const message = explain(error)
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
