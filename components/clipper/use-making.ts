"use client"

import { useEffect, useSyncExternalStore } from "react"

import { busyMaking, makings, putAway, subscribe, type Making } from "@/lib/clipper/making"
import type { ClipView } from "@/lib/clipper/rules"

const none: Making[] = []

/** The clips this tab is making into videos (lib/clipper/making.ts). */
export function useMakings(): Making[] {
  return useSyncExternalStore(subscribe, makings, () => none)
}

/** How the making of one clip stands, if it is being made. */
export function useMakingOf(clipId: string): Making | null {
  return useMakings().find((job) => job.clipId === clipId) ?? null
}

/* Hands each clip of a source to the page as soon as it is made, and puts
   its job away: from then on the clip the page holds says it is made. */
export function useMadeClips(sourceId: string, onMade: (clip: ClipView) => void) {
  const jobs = useMakings()
  useEffect(() => {
    for (const job of jobs) {
      if (job.sourceId !== sourceId || !job.made) continue
      onMade(job.made)
      putAway(job.clipId)
    }
  }, [jobs, sourceId, onMade])
}

/** Asks before the tab is closed or reloaded while a clip is being made: it is made in this tab and nowhere else. */
export function useKeepTabOpenWhileMaking() {
  const jobs = useMakings()
  const working = jobs.length > 0 && busyMaking()
  useEffect(() => {
    if (!working) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", ask)
    return () => window.removeEventListener("beforeunload", ask)
  }, [working])
}
