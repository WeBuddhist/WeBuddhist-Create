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

/** Whether something is going on that the page should keep asking after: the run, a sheet or a frame being drawn, or a clip being recorded. */
const busy = (script: ScriptView) =>
  script.status === "generating" ||
  script.look.characters.some((member) => member.sheetStatus === "drawing") ||
  script.frames.some((frame) => frame.status === "drawing") ||
  script.audio.some((clip) => clip.status === "recording")

/* A script as the server rendered it, kept current while it is being
   written or drawn: a run goes on without any page (app/api/scripts/
   generate, and each sheet's drawing), so a page opened on a script that
   is not finished asks after it every few seconds until it is, then stops.

   The answer replaces the page's own copy only where it is news: it shows
   the run has ended, or it is newer. Otherwise the page wins, so an edit
   just saved (which re-renders the page) is not undone by an older answer
   the tab still holds. */
export function useScript(initial: ScriptView): ScriptView {
  const query = useQuery({
    queryKey: ["script", initial.id],
    queryFn: ({ signal }) => fetchScript(initial.id, signal),
    enabled: busy(initial),
    refetchInterval: (current) => {
      const script = current.state.data?.script
      return !script || busy(script) ? POLL_MS : false
    },
  })
  const live = query.data?.script
  if (!live) return initial
  const ended = initial.status === "generating" && live.status !== "generating"
  // A sheet or a frame is drawn, or a clip recorded, or failed, without the script's own row changing.
  const drawn =
    initial.look.characters.some((member) => {
      const now = live.look.characters.find((other) => other.id === member.id)
      return member.sheetStatus === "drawing" && now && now.sheetStatus !== "drawing"
    }) ||
    initial.frames.some((frame) => {
      const now = live.frames.find((other) => other.id === frame.id)
      return frame.status === "drawing" && now && now.status !== "drawing"
    }) ||
    initial.audio.some((clip) => {
      const now = live.audio.find((other) => other.id === clip.id)
      return clip.status === "recording" && now && now.status !== "recording"
    })
  return ended || drawn || live.updatedAt > initial.updatedAt ? live : initial
}

/* A script the Write page has just asked for, read once its run has ended
   or gone out of hearing: the saved script is the one to show, since its
   title is written after its text and its marks are checked against the
   passages. While it is still being written this asks again every few
   seconds. Null until there is an answer. */
export function useSavedScript(id: string | null, wanted: boolean): { script: ScriptView | null; unread: boolean } {
  const query = useQuery({
    queryKey: ["script", id],
    queryFn: ({ signal }) => fetchScript(id as string, signal),
    enabled: wanted && id !== null,
    refetchInterval: (current) => (current.state.data?.script.status === "generating" ? POLL_MS : false),
  })
  return { script: query.data?.script ?? null, unread: query.isError }
}
