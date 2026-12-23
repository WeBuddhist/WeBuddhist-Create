import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { charge, refundQuietly } from "@/lib/credits"
import { db } from "@/lib/db"
import { findPassages, type FoundPassage } from "@/lib/script/agents/finder"
import { isLibraryConfigured } from "@/lib/library/search"
import { explain, type RunEvent } from "@/lib/script/agents/run"
import { scriptModel } from "@/lib/script/model"
import { MAX_PROMPT_LENGTH } from "@/lib/script/rules"

/* The Library tool's search: a question in, passages of the WeBuddhist
   library out (lib/library/finder.ts), and how the search is going while
   it runs.

   The answer is a stream of lines, each a JSON object (FindLine): what the
   agent does (it searches, the library answers, passages are read, as
   RunEvent says them), then `done` with the passages or `failed`. A request
   refused before anything starts (signed out, an empty question, no model
   or no library on this deployment, no credits left) is an ordinary JSON
   answer with a message instead.

   Nothing is saved: a search lives on the page that asked for it, and a
   creator who leaves the page ends it. No run is counted against a day's
   limit either; a search is a few short rounds of a cheap model. It takes
   a credit as it begins (lib/credits.ts), kept under an id made here since
   a search has no row, and the credit comes back when the search fails. A
   search the creator walked away from keeps it. */

export type FindLine = RunEvent | { type: "done"; passages: FoundPassage[]; note: string | null } | { type: "failed"; message: string }

const question = z.object({ question: z.string().trim().min(1).max(MAX_PROMPT_LENGTH) })

export async function POST(request: Request) {
  return withUser(async (user) => {
    const asked = question.safeParse(await request.json().catch(() => null))
    if (!asked.success) return answer({ error: "bad_request", message: "Say what you are looking for." }, 400)
    if (!isLibraryConfigured()) {
      return answer({ error: "library_off", message: "The WeBuddhist library is not connected on this deployment yet." }, 503)
    }
    // Before the stream opens: a deployment with no model is refused here.
    const model = scriptModel()
    const spend = crypto.randomUUID()
    await charge(db(), user.id, [{ what: "search", ref: spend }])

    const encoder = new TextEncoder()
    const stop = new AbortController()
    let page!: ReadableStreamDefaultController<Uint8Array>
    let listening = true
    const say = (line: FindLine) => {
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
      // The page went away: nobody is left to read the passages, so the search stops.
      cancel() {
        listening = false
        stop.abort()
      },
    })

    void (async () => {
      try {
        const found = await findPassages(asked.data.question, say, model, stop.signal)
        say({ type: "done", ...found })
      } catch (error) {
        if (!stop.signal.aborted) {
          await refundQuietly(db(), spend)
          say({ type: "failed", message: explain(error, "search") })
        }
      }
      if (listening) page.close()
    })()

    return new Response(lines, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    })
  })
}
