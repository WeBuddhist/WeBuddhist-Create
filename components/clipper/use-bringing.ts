"use client"

import { useEffect, useSyncExternalStore } from "react"

import { bringing, busy, goingToJob, localFile, localUrl, subscribe, type Bringing } from "@/lib/clipper/bring"

const none: Bringing[] = []

/** The videos on their way from this tab to the studio (lib/clipper/bring.ts). */
export function useBringing(): Bringing[] {
  return useSyncExternalStore(subscribe, bringing, () => none)
}

/** What is on its way for one source, if anything. */
export function useBringingOf(sourceId: string): Bringing | null {
  return useBringing().find((job) => job.sourceId === sourceId) ?? null
}

/** What is on its way for the source whose page this tab is going to, straight from bringing its video. */
export function useGoingTo(): Bringing | null {
  return useSyncExternalStore(subscribe, goingToJob, () => null)
}

/** The file this tab holds for a source: what its page plays from. */
export function useLocalFile(sourceId: string): File | null {
  return useSyncExternalStore(
    subscribe,
    () => localFile(sourceId),
    () => null,
  )
}

/** An address the player can play that file from, while this tab holds it. */
export function useLocalUrl(sourceId: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => localUrl(sourceId),
    () => null,
  )
}

/* Asks before the tab is closed or reloaded while a video is on its way:
   the file is only here, and the sending would stop. */
export function useKeepTabOpen() {
  const jobs = useBringing()
  const sending = jobs.length > 0 && busy()
  useEffect(() => {
    if (!sending) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", ask)
    return () => window.removeEventListener("beforeunload", ask)
  }, [sending])
}
