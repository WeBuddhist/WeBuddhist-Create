"use client"

import { useQuery } from "@tanstack/react-query"

import type { ScriptResponse } from "@/app/api/scripts/[scriptId]/route"
import type { ScriptView } from "@/lib/scripts"

const POLL_MS = 3_000

async function fetchScript(id: string, signal: AbortSignal): Promise<ScriptResponse> {
  const response = await fetch(`/api/scripts/${id}`, { signal, cache: "no-store" })
  if (!response.ok) throw new Error(`Could not read the script (${response.status})`)
  return response.json()
}

/* A script as the server rendered it, kept current while it is being
   written: a run goes on without any page (app/api/scripts/generate), so
   a page opened on a script that is not finished asks after it every few
   seconds until it is, then stops.

   The answer replaces the page's own copy only where it is news: it shows
   the run has ended, or it is newer. Otherwise the page wins, so an edit
   just saved (which re-renders the page) is not undone by an older answer
   the tab still holds. */
export function useScript(initial: ScriptView): ScriptView {
  const query = useQuery({
    queryKey: ["script", initial.id],
    queryFn: ({ signal }) => fetchScript(initial.id, signal),
    enabled: initial.status === "generating",
    refetchInterval: (current) => {
      const script = current.state.data?.script
      return !script || script.status === "generating" ? POLL_MS : false
    },
  })
  const live = query.data?.script
  if (!live) return initial
  const ended = initial.status === "generating" && live.status !== "generating"
  return ended || live.updatedAt > initial.updatedAt ? live : initial
}
