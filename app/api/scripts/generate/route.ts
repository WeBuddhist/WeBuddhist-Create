import { after } from "next/server"

import { withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { readPassage } from "@/lib/library/search"
import { explain, type RunEvent } from "@/lib/script/agents/run"
import { writeScript } from "@/lib/script/agents/script"
import { writeBrief } from "@/lib/script/agents/story"
import { scriptModel, type ScriptModel } from "@/lib/script/model"
import { generateInput, type Brief } from "@/lib/script/rules"
import { skillFor } from "@/lib/script/skills"
import { failScript, finishBrief, finishScript, reviseScript, ScriptError, startFromBrief, startScript, type Writing } from "@/lib/scripts"

/* Runs one stage of a story, and tells the page how it is going while it
   does. The stages:

   - `brief`: a new script row; the story agent plans the story from the
     request (and from a passage chosen in the Library tool, when one
     came with it), in the beats of the skill it was asked from, or of
     the studio's own story when none was, and the row ends `briefed`, holding the brief.
   - `script`: the creator has read the brief and sends it back as they
     edited it; the script agent writes the script from it, and the row
     ends `ready`.
   - `revise`: a new row that revises a finished script with the
     creator's notes; written as `script` is.

   The answer is a stream of lines, each a JSON object (GenerateLine):
   `started` with the script's id, then what the agents do (they search,
   they find, they write), then `done` or `failed`. A request
   that is refused before anything starts (signed out, over the day's
   limit, a run already going, no model set up, a brief sent for a script
   that is not waiting for one, a revision asked of a script that is not
   finished) is an ordinary JSON answer with a message instead.

   The run does not depend on anyone listening. The story's row
   exists from the first line, `generating`, and is finished or failed in
   the database whether or not the page is still there: a creator who
   closes the tab finds the story among their scripts. What stops a
   run is the server stopping, and then the row reads as failed after ten minutes (RUN_TIMEOUT_MS). */

export type GenerateLine =
  | { type: "started"; id: string }
  | RunEvent
  /** The story is planned. */
  | { type: "brief"; brief: Brief }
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

    const open = async (): Promise<{ id: string; work: () => Promise<void> }> => {
      switch (asked.stage) {
        case "brief": {
          const skill = skillFor(asked.skill)
          if (!skill) throw new ScriptError("That skill is not one the studio has. Choose another format.")
          // A passage from the Library tool is read again here, not taken from the page: before a row is opened, so one the library will not give is refused.
          const passage = asked.passage ? await readPassage(asked.passage) : null
          if (asked.passage && !passage) {
            throw new ScriptError(
              "The passage you chose could not be read from the WeBuddhist library. Remove it, or try again in a minute.",
            )
          }
          const id = await startScript(db(), user.id, asked)
          return {
            id,
            work: async () => {
              const planned = await writeBrief({ ...asked, skill, passage: passage && { ...passage, key: "p1" } }, say, model)
              await finishBrief(db(), id, planned)
              say({ type: "brief", brief: planned.brief })
            },
          }
        }
        case "script": {
          const writing = await startFromBrief(db(), user.id, asked.id, asked.brief)
          return { id: writing.id, work: () => write(writing, say, model) }
        }
        case "revise": {
          const writing = await reviseScript(db(), user.id, asked.id, asked.notes)
          return { id: writing.id, work: () => write(writing, say, model) }
        }
      }
    }
    const { id, work } = await open()
    say({ type: "started", id })

    const run = (async () => {
      try {
        await work()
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

/** The writing stage: the script, then the row is closed with it. */
async function write(writing: Writing, say: (line: GenerateLine) => void, model: ScriptModel) {
  const written = await writeScript(writing, say, model)
  await finishScript(db(), writing.id, written)
}
