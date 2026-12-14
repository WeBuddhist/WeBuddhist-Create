"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import type { GenerateLine } from "@/app/api/scripts/generate/route"

/* The Write page's thread, as the page sees it: each turn is one request
   to /api/scripts/generate and the lines that come back (GenerateLine),
   folded into what to show. A turn is one script: the route writes a new
   one for every request and does not revise an earlier one.

   The run itself is the server's. If this page goes away, or the
   connection drops, the script is still written and saved, so `lost`
   (lines stopped coming, and no end was said) is not a failure: the page
   asks after the script until it is ready (useSavedScript). */

/** One search of the library during a run. */
export type Search = {
  /** The words searched for. */
  queries: string[]
  /** Passages it brought back that the run had not seen yet. Null while it is still going. */
  passages: number | null
}

export type Turn = {
  /** The turn's own name on this page. The script's id comes later, and not at all for a request that is refused. */
  key: string
  prompt: string
  durationSeconds: number
  phase: "starting" | "searching" | "writing" | "done" | "lost" | "failed"
  /** The script's id, once the server has said it. */
  id: string | null
  /** What has been written so far. Emptied when a search starts: words before a search are not the script. */
  text: string
  /** The searches so far, in order. */
  searches: Search[]
  /** Why it failed. */
  message: string | null
}

/** Whether a turn is still being listened to. */
export const isRunning = (turn: Turn) => turn.phase === "starting" || turn.phase === "searching" || turn.phase === "writing"

const CONNECTION = "The connection was lost before the script was started. Check that you are online and try again."

/** A turn after one more line of its answer. */
export function takeLine(turn: Turn, line: GenerateLine): Turn {
  switch (line.type) {
    case "started":
      return { ...turn, id: line.id }
    case "searching":
      return { ...turn, phase: "searching", text: "", searches: [...turn.searches, { queries: line.queries, passages: null }] }
    case "found": {
      // The answer to the search still open. A count with no search before it is kept as a search for nothing.
      const open = turn.searches.findIndex((search) => search.passages === null)
      const searches =
        open < 0
          ? [...turn.searches, { queries: [], passages: line.passages }]
          : turn.searches.map((search, index) => (index === open ? { ...search, passages: line.passages } : search))
      return { ...turn, searches }
    }
    case "text":
      return { ...turn, phase: "writing", text: turn.text + line.delta }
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

export function useGenerate() {
  const [turns, setTurns] = useState<Turn[]>([])
  const leaving = useRef<AbortController | null>(null)
  const asked = useRef(0)
  // Leaving the page stops the listening, not the writing.
  useEffect(() => () => leaving.current?.abort(), [])

  const start = useCallback(async (input: { prompt: string; durationSeconds: number }) => {
    const abort = new AbortController()
    leaving.current = abort
    let turn: Turn = { key: `turn-${++asked.current}`, ...input, phase: "starting", id: null, text: "", searches: [], message: null }
    setTurns((before) => [...before, turn])
    const show = (next: Turn) => {
      turn = next
      setTurns((before) => before.map((other) => (other.key === next.key ? next : other)))
    }
    // The lines stopped without an ending: a script that was started is still being written, one that was not never will be.
    const cut = () => show(turn.id ? { ...turn, phase: "lost" } : { ...turn, phase: "failed", message: CONNECTION })

    try {
      const response = await fetch("/api/scripts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: abort.signal,
      })
      if (!response.ok || !response.body) {
        const refusal = (await response.json().catch(() => null)) as { message?: string } | null
        return show({ ...turn, phase: "failed", message: refusal?.message ?? `The script could not be started (${response.status}).` })
      }
      const ended = await readLines<GenerateLine>(response.body, (line) => {
        show(takeLine(turn, line))
        return line.type === "done" || line.type === "failed"
      })
      if (!ended) cut()
    } catch {
      if (!abort.signal.aborted) cut()
    }
  }, [])

  return { turns, start }
}
