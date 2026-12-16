import { after } from "next/server"

import { withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { reviewScript } from "@/lib/script/agents/review"
import { explain, type RunEvent } from "@/lib/script/agents/run"
import { writeScript } from "@/lib/script/agents/script"
import { writeBrief } from "@/lib/script/agents/story"
import { scriptModel, type ScriptModel } from "@/lib/script/model"
import { generateInput, type Brief, type Review } from "@/lib/script/rules"
import {
  failScript,
  finishBrief,
  finishReview,
  finishScript,
  reviseScript,
  startFromBrief,
  startReview,
  startScript,
  type Writing,
} from "@/lib/scripts"

/* Runs one stage of a story, and tells the page how it is going while it
   does. The stages:

   - `brief`: a new script row; the story agent plans the story from the
     request, and the row ends `briefed`, holding the brief.
   - `script`: the creator has read the brief and sends it back as they
     edited it; the script agent writes the script from it, and the row
     ends `ready`.
   - `review`: the creator asks for fresh eyes on a finished script; the
     reviewer reads it, the review is kept on the row, which stays
     `ready` throughout. Nothing reviews a script unasked.
   - `revise`: a new row that revises a finished script, with the review,
     if there is one, and the creator's notes; written as `script` is.

   The answer is a stream of lines, each a JSON object (GenerateLine):
   `started` with the script's id, then what the agents do (they search,
   they find, they write, they review), then `done` or `failed`. A request
   that is refused before anything starts (signed out, over the day's
   limit, a run already going, no model set up, a brief sent for a script
   that is not waiting for one, a review asked of a script that is not
   finished) is an ordinary JSON answer with a message instead.

   The run does not depend on anyone listening. A writing stage's row
   exists from the first line, `generating`, and is finished or failed in
   the database whether or not the page is still there: a creator who
   closes the tab finds the story among their scripts. A review that
   fails is not the script's failure: the row keeps its words and its
   earlier review, and only the stream says what went wrong. What stops a
   run is the server stopping, and then a writing row reads as failed
   after ten minutes (RUN_TIMEOUT_MS). */

export type GenerateLine =
  | { type: "started"; id: string }
  | RunEvent
  /** The story is planned. */
  | { type: "brief"; brief: Brief }
  /** The script is being read with fresh eyes. */
  | { type: "reviewing" }
  /** What the reviewer said. */
  | { type: "review"; review: Review }
  | { type: "done"; id: string }
  | { type: "failed"; id: string; message: string }

export async function POST(request: Request) {
  return withUser(async (user) => {
    const asked = generateInput.parse(await request.json().catch(() => null))
    // Before a row is opened: a deployment with no model is refused here, and no run is counted.
    const model = scriptModel()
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

    const open = async (): Promise<{ id: string; writing: boolean; work: () => Promise<void> }> => {
      switch (asked.stage) {
        case "brief": {
          const id = await startScript(db(), user.id, asked)
          return {
            id,
            writing: true,
            work: async () => {
              const planned = await writeBrief(asked, say, model)
              await finishBrief(db(), id, planned)
              say({ type: "brief", brief: planned.brief })
            },
          }
        }
        case "script": {
          const writing = await startFromBrief(db(), user.id, asked.id, asked.brief)
          return { id: writing.id, writing: true, work: () => write(writing, say, model) }
        }
        case "revise": {
          const writing = await reviseScript(db(), user.id, asked.id, asked.notes)
          return { id: writing.id, writing: true, work: () => write(writing, say, model) }
        }
        case "review": {
          const script = await startReview(db(), user.id, asked.id)
          return {
            id: script.id,
            writing: false,
            work: async () => {
              say({ type: "reviewing" })
              const review = await reviewScript(script, model)
              await finishReview(db(), script.id, review)
              say({ type: "review", review })
            },
          }
        }
      }
    }
    const { id, writing, work } = await open()
    say({ type: "started", id })

    const run = (async () => {
      try {
        await work()
        say({ type: "done", id })
      } catch (error) {
        const message = explain(error, writing ? "writing" : "reviewing")
        if (writing) {
          await failScript(db(), id, message).catch((failure) => console.error("script: could not record a failed run", failure))
        }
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

/** The writing stage: the script, then the row is closed with it. It is not reviewed until the creator asks. */
async function write(writing: Writing, say: (line: GenerateLine) => void, model: ScriptModel) {
  const written = await writeScript(writing, say, model)
  await finishScript(db(), writing.id, written)
}
