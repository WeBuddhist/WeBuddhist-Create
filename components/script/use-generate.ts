"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import type { GenerateLine } from "@/app/api/scripts/generate/route"

/* A run, as the page sees it: the request to /api/scripts/generate and
   the lines that come back (GenerateLine), folded into what to show.

   The run itself is the server's. If this page goes away, or the
   connection drops, the script is still written and saved, so `lost`
   (lines stopped coming, and no end was said) is not a failure: the page
   takes the creator to the script, which waits there for itself. */

export type Run =
  | { phase: "idle" }
  | {
      phase: "starting" | "searching" | "writing" | "done" | "lost"
      /** The script's id, once the server has said it. */
      id: string | null
      /** What has been written so far. Emptied when a search starts: words before a search are not the script. */
      text: string
      /** The words of the search going on, or of the last one. */
      queries: string[]
      /** Passages found so far, over all searches. Null until one has come back. */
      found: number | null
    }
  | { phase: "failed"; id: string | null; message: string }

const CONNECTION = "The connection was lost before the script was started. Check that you are online and try again."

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
  const [run, setRun] = useState<Run>({ phase: "idle" })
  const leaving = useRef<AbortController | null>(null)
  // Leaving the page stops the listening, not the writing.
  useEffect(() => () => leaving.current?.abort(), [])

  const start = useCallback(async (input: { prompt: string; durationSeconds: number }) => {
    const abort = new AbortController()
    leaving.current = abort
    let state: Extract<Run, { text: string }> = { phase: "starting", id: null, text: "", queries: [], found: null }
    const show = (next: Partial<typeof state>) => setRun((state = { ...state, ...next }))
    show({})

    try {
      const response = await fetch("/api/scripts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: abort.signal,
      })
      if (!response.ok || !response.body) {
        const refusal = (await response.json().catch(() => null)) as { message?: string } | null
        return setRun({ phase: "failed", id: null, message: refusal?.message ?? `The script could not be started (${response.status}).` })
      }

      const take = (line: GenerateLine) => {
        if (line.type === "started") show({ id: line.id })
        else if (line.type === "searching") show({ phase: "searching", queries: line.queries, text: "" })
        else if (line.type === "found") show({ found: (state.found ?? 0) + line.passages })
        else if (line.type === "text") show({ phase: "writing", text: state.text + line.delta })
        else if (line.type === "done") show({ phase: "done", id: line.id })
        else setRun({ phase: "failed", id: line.id, message: line.message })
        return line.type === "done" || line.type === "failed"
      }

      if (await readLines<GenerateLine>(response.body, take)) return
      // The lines stopped without an ending.
      if (state.id) show({ phase: "lost" })
      else setRun({ phase: "failed", id: null, message: CONNECTION })
    } catch {
      if (abort.signal.aborted) return
      if (state.id) show({ phase: "lost" })
      else setRun({ phase: "failed", id: null, message: CONNECTION })
    }
  }, [])

  return { run, start }
}
