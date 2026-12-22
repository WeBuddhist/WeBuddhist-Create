"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"

import type { SourceResponse } from "@/app/api/clipper/sources/[sourceId]/route"
import type { WordsResponse } from "@/app/api/clipper/sources/[sourceId]/words/route"
import type { ClipView, SourceView } from "@/lib/clipper/rules"

export const POLL_MS = 3_000

async function fetchSource(id: string, signal: AbortSignal): Promise<SourceResponse> {
  const response = await fetch(`/api/clipper/sources/${id}`, { signal, cache: "no-store" })
  if (!response.ok) throw new Error(`Could not read the video (${response.status})`)
  return response.json()
}

async function fetchWords(id: string, signal: AbortSignal): Promise<WordsResponse> {
  const response = await fetch(`/api/clipper/sources/${id}/words`, { signal, cache: "no-store" })
  if (!response.ok) throw new Error(`Could not read the transcript (${response.status})`)
  return response.json()
}

/** Whether the page should keep asking after a source: a step is under way, or its video is on its way up. */
export const inProgress = (source: SourceView) =>
  source.status === "waiting" || source.status === "listening" || source.status === "choosing" || source.video.state === "uploading"

const key = (id: string) => ["clipper", id] as const

/* A source as the server rendered it, kept current while it is written
   down and clips are proposed: that work goes on without any page
   (lib/clipper/worker.ts), so a page opened on a source that is not ready
   asks after it every few seconds until it is, then stops. */
export function useSource(initial: SourceView): SourceView {
  const query = useQuery({
    queryKey: key(initial.id),
    queryFn: ({ signal }) => fetchSource(initial.id, signal),
    initialData: { source: initial },
    // The page's copy is as old as its render; one this tab already holds may be older still.
    refetchOnMount: "always",
    // And on coming back to the tab: the links to the video and to made clips last an hour.
    refetchOnWindowFocus: true,
    refetchInterval: (current) => {
      const source = current.state.data?.source
      return !source || inProgress(source) ? POLL_MS : false
    },
  })
  return query.data.source
}

/** What the page does to its own copy of a source after it changed something. */
export function useSourceCache(sourceId: string) {
  const client = useQueryClient()
  const change = useCallback(
    (edit: (source: SourceView) => SourceView) =>
      client.setQueryData<SourceResponse>(key(sourceId), (held) => (held ? { source: edit(held.source) } : held)),
    [client, sourceId],
  )
  return {
    /** Puts a clip in, or in the place of the one it was. */
    keepClip: useCallback(
      (clip: ClipView) =>
        change((source) => {
          const others = source.clips.filter((other) => other.id !== clip.id)
          const clips = [...others, clip].sort((a, b) => a.startMs - b.startMs)
          return { ...source, clips, clipCount: clips.length }
        }),
      [change],
    ),
    dropClip: useCallback(
      (clipId: string) =>
        change((source) => {
          const clips = source.clips.filter((clip) => clip.id !== clipId)
          return { ...source, clips, clipCount: clips.length }
        }),
      [change],
    ),
    rename: useCallback((title: string) => change((source) => ({ ...source, title })), [change]),
    /** Says a step has begun, before the next asking would. */
    began: useCallback((status: "listening" | "choosing") => change((source) => ({ ...source, status, message: null })), [change]),
    /** Asks after the source now. */
    refresh: useCallback(() => client.invalidateQueries({ queryKey: key(sourceId), exact: true }), [client, sourceId]),
  }
}

/** The words heard in a source, asked for once it has been written down. */
export function useWords(source: SourceView) {
  const query = useQuery({
    queryKey: [...key(source.id), "words"],
    queryFn: ({ signal }) => fetchWords(source.id, signal),
    enabled: source.heard,
    staleTime: Infinity,
  })
  return { words: query.data?.words ?? null, failed: query.isError }
}
