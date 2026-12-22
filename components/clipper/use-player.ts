"use client"

import { useCallback, useEffect, useState } from "react"

/* The video on a source's page, as the rest of the page uses it: where it
   is, whether it is playing, and two things to ask of it: go to a moment,
   or play one stretch (a clip) and stop at its end. */

export type Playing = { clipId: string; startMs: number; endMs: number }

export function usePlayer() {
  // Kept as state, not a ref: the listeners below are put on when the element arrives.
  const [element, setElement] = useState<HTMLVideoElement | null>(null)
  const [timeMs, setTimeMs] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [stretch, setStretch] = useState<Playing | null>(null)

  useEffect(() => {
    if (!element) return
    const time = () => setTimeMs(Math.round(element.currentTime * 1000))
    const play = () => setPlaying(true)
    const pause = () => {
      setPlaying(false)
      setStretch(null)
    }
    element.addEventListener("timeupdate", time)
    element.addEventListener("seeked", time)
    element.addEventListener("play", play)
    element.addEventListener("pause", pause)
    element.addEventListener("ended", pause)
    return () => {
      element.removeEventListener("timeupdate", time)
      element.removeEventListener("seeked", time)
      element.removeEventListener("play", play)
      element.removeEventListener("pause", pause)
      element.removeEventListener("ended", pause)
    }
  }, [element])

  // While a clip plays, its end is watched for on every frame: the video's own clock ticks only four times a second.
  useEffect(() => {
    if (!element || !stretch) return
    let frame = requestAnimationFrame(function watch() {
      const now = element.currentTime * 1000
      if (now >= stretch.endMs) {
        element.pause()
        return
      }
      // Moved out of the clip by hand: it is no longer the clip that is playing.
      if (now < stretch.startMs - 500) {
        setStretch(null)
        return
      }
      frame = requestAnimationFrame(watch)
    })
    return () => cancelAnimationFrame(frame)
  }, [element, stretch])

  const seek = useCallback(
    (ms: number) => {
      if (!element) return
      setStretch(null)
      element.currentTime = ms / 1000
      setTimeMs(ms)
    },
    [element],
  )

  const playStretch = useCallback(
    (next: Playing) => {
      if (!element) return
      element.currentTime = next.startMs / 1000
      setTimeMs(next.startMs)
      // Set after the play begins: pausing, which a play in progress may do first, clears it.
      void element
        .play()
        .then(() => setStretch(next))
        .catch(() => {})
    },
    [element],
  )

  /** Goes to a moment and plays on from it. */
  const playAt = useCallback(
    (ms: number) => {
      if (!element) return
      setStretch(null)
      element.currentTime = ms / 1000
      setTimeMs(ms)
      void element.play().catch(() => {})
    },
    [element],
  )

  const stop = useCallback(() => element?.pause(), [element])

  return { attach: setElement, has: element !== null, timeMs, playing, stretch, seek, playAt, playStretch, stop }
}

export type Player = ReturnType<typeof usePlayer>
