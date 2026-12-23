"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"

import type { GenerateLine } from "@/app/api/scripts/generate/route"
import { creditsChanged } from "@/lib/credits/changed"
import type { RunEvent } from "@/lib/script/agents/run"
import type { Brief, GenerateInput, Stage } from "@/lib/script/rules"

/* The Write page's thread, as the page sees it: each turn is one request
   to /api/scripts/generate, for one stage of a story (GenerateInput in
   lib/script/rules.ts), and the lines that come back (GenerateLine),
   folded into what to show. A `brief` turn ends with the story's plan, a
   `script` turn with the script, a `revise` turn with a new script
   written from a finished one and the creator's notes.

   The run itself is the server's. If this page goes away, or the
   connection drops, the stage is still finished and saved, so `lost`
   (lines stopped coming, and no end was said) is not a failure: the page
   asks after the script until it is ready (useSavedScript). */

type Line<Type extends GenerateLine["type"]> = Extract<GenerateLine, { type: Type }>

/* One search of the library during a run. It goes in three stages, and
   each is here once it has ended, with what it came to and what it cost
   (RunEvent in lib/script/agents/run.ts). */
export type Search = {
  /** The words searched for. */
  queries: string[]
  /** What the library's search answered for each query. */
  matched: Line<"matched"> | null
  /** The passages chosen from the places matched. */
  chosen: Line<"chosen"> | null
  /** The passages read and handed to the writer, and how many of them the run had not seen yet. */
  found: Line<"found"> | null
  /** The library could not be reached, and the search ended where it was, with nothing. */
  unanswered: boolean
}

/** Whether a search has ended: with passages, or without an answer. A search that is not over when its run is, stopped with the run. */
export const isOver = (search: Search) => search.found !== null || search.unanswered

const asked = (queries: string[]): Search => ({ queries, matched: null, chosen: null, found: null, unanswered: false })

export type Turn = {
  /** The turn's own name on this page. The script's id comes later, and not at all for a request that is refused. */
  key: string
  /** Which stage was asked for. */
  stage: Stage
  /** What the creator wrote for this turn: the request, or the notes for a revision. Empty for "write the script". */
  prompt: string
  durationSeconds: number
  /** The skill a `brief` turn plans from (lib/script/skills.ts). Null for the studio's own story, and for other stages. */
  skill: string | null
  phase: "starting" | "searching" | "writing" | "done" | "lost" | "failed"
  /** The script's id, once the server has said it. For every stage but `brief` it is known from the start. */
  id: string | null
  /** What has been written so far. Emptied when a search starts: words before a search are not the script. */
  text: string
  /** The searches so far, in order. */
  searches: Search[]
  /** The story's plan, once a `brief` turn has it. */
  brief: Brief | null
  /** Why it failed. */
  message: string | null
}

/** Whether a turn is still being listened to. */
export const isRunning = (turn: Turn) => turn.phase === "starting" || turn.phase === "searching" || turn.phase === "writing"

type SearchLine = Extract<RunEvent, { type: "searching" | "matched" | "chosen" | "found" | "unanswered" }>

/** The searches of a run after one more line about them: a new search, or the next stage of the one still open. */
export function takeSearch(searches: Search[], line: SearchLine): Search[] {
  if (line.type === "searching") return [...searches, asked(line.queries)]
  // A stage of the search still open. One with no search before it is kept as a search for nothing.
  const open = searches.findIndex((search) => !isOver(search))
  const all = open < 0 ? [...searches, asked([])] : searches
  const at = open < 0 ? all.length - 1 : open
  const stage: Partial<Search> = line.type === "unanswered" ? { unanswered: true } : { [line.type]: line }
  return all.map((search, index) => (index === at ? { ...search, ...stage } : search))
}

/** A turn after one more line of its answer. */
export function takeLine(turn: Turn, line: GenerateLine): Turn {
  switch (line.type) {
    case "started":
      return { ...turn, id: line.id }
    case "searching":
      return { ...turn, phase: "searching", text: "", searches: takeSearch(turn.searches, line) }
    case "matched":
    case "chosen":
    case "found":
    case "unanswered":
      return { ...turn, searches: takeSearch(turn.searches, line) }
    case "text":
      return { ...turn, phase: "writing", text: turn.text + line.delta }
    case "brief":
      return { ...turn, brief: line.brief }
    case "done":
      return { ...turn, phase: "done", id: line.id }
    case "failed":
      return { ...turn, phase: "failed", id: line.id, message: line.message }
  }
}

/* Reads an answer that comes as lines of JSON, one thing a line, giving
   each to `take` as it is complete. The network cuts the answer where it
   likes, in the middle of a line or of a letter, so what has come is kept
   until its line has ended. Stops when `take` says that was the last
   line, and says whether it did: false is an answer that ran out first. */
export async function readLines<Line>(body: ReadableStream<Uint8Array>, take: (line: Line) => boolean): Promise<boolean> {
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader()
  let pending = ""
  for (;;) {
    const { value, done } = await reader.read()
    pending += value ?? ""
    const lines = pending.split("\n")
    pending = done ? "" : (lines.pop() ?? "")
    for (const line of lines) {
      if (line.trim() && take(JSON.parse(line) as Line)) {
        void reader.cancel()
        return true
      }
    }
    if (done) return false
  }
}

/** A turn as it begins, from what was asked. */
export function openTurn(key: string, input: GenerateInput, durationSeconds: number): Turn {
  return {
    key,
    stage: input.stage,
    prompt: input.stage === "brief" ? input.prompt : input.stage === "revise" ? input.notes : "",
    durationSeconds,
    skill: input.stage === "brief" ? (input.skill ?? null) : null,
    phase: "starting",
    id: input.stage === "brief" ? null : input.id,
    text: "",
    searches: [],
    brief: input.stage === "script" ? input.brief : null,
    message: null,
  }
}

export function useGenerate(initial: Turn[] = []) {
  const t = useTranslations("script.useGenerate")
  const [turns, setTurns] = useState<Turn[]>(initial)
  const leaving = useRef<AbortController | null>(null)
  const asked = useRef(initial.length)
  // Leaving the page stops the listening, not the writing.
  useEffect(() => () => leaving.current?.abort(), [])

  /** Asks for a stage. `durationSeconds` is the story's, shown with the turn. */
  const start = useCallback(
    async (input: GenerateInput, durationSeconds: number) => {
      const abort = new AbortController()
      leaving.current = abort
      let turn = openTurn(`turn-${++asked.current}`, input, durationSeconds)
      setTurns((before) => [...before, turn])
      const show = (next: Turn) => {
        turn = next
        setTurns((before) => before.map((other) => (other.key === next.key ? next : other)))
      }
      // The lines stopped without an ending: a stage that was started is still running, one that was not never will be.
      const cut = () => show(turn.id ? { ...turn, phase: "lost" } : { ...turn, phase: "failed", message: t("connection") })

      try {
        const response = await fetch("/api/scripts/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
          signal: abort.signal,
        })
        if (!response.ok || !response.body) {
          const refusal = (await response.json().catch(() => null)) as { message?: string } | null
          return show({
            ...turn,
            id: null,
            phase: "failed",
            message: refusal?.message ?? t("notStarted", { status: response.status }),
          })
        }
        const ended = await readLines<GenerateLine>(response.body, (line) => {
          show(takeLine(turn, line))
          return line.type === "done" || line.type === "failed"
        })
        if (!ended) cut()
      } catch {
        if (!abort.signal.aborted) cut()
      } finally {
        // A stage takes credits as it starts, and gives them back if it fails.
        creditsChanged()
      }
    },
    [t],
  )

  return { turns, start }
}
