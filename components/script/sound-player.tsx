"use client"

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { Slider } from "@base-ui/react/slider"
import { useQuery } from "@tanstack/react-query"
import { PauseIcon, PlayIcon } from "@phosphor-icons/react"
import { cn } from "cn"

import type { LevelsResponse } from "@/app/api/scripts/[scriptId]/voice/[clipId]/levels/route"
import { Button } from "@/components/ui/button"
import { timeLabel } from "@/lib/script/rules"

/* A player for one sound: play and pause, the sound's wave, and the time.

   The wave is a grid of dots, a column for each moment, with more of the
   column lit the louder that moment is; what has been played is dark. It
   is also where the place in the sound is chosen, by pressing or dragging
   on it, or with the arrow keys. Until the loudness is there, or where it
   cannot be told, the middle row alone is lit and everything still works.

   The browser's own <audio> does the playing, unseen. Nothing is fetched
   from it until play is pressed. One sound plays at a time, and one that
   is folded away falls silent. */

/** The grid, in pixels: the dots' size, and from one to the next across and down. */
const DOT = 3
const ACROSS = 6
const DOWN = 5
const ROWS = 7
const HEIGHT = (ROWS - 1) * DOWN + DOT
const MIDDLE = (ROWS - 1) / 2

/** How far a key moves the place in the sound, in seconds. */
const KEYS: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }

/** How many columns fit in `width` pixels. */
export const columnsIn = (width: number) => Math.max(0, Math.floor((width - DOT) / ACROSS) + 1)

/** How far from the middle row each of `columns` is lit, 0 to 3: the loudness of its stretch of the sound. */
export function reach(levels: number[], columns: number): number[] {
  return Array.from({ length: columns }, (_, column) => {
    const from = Math.floor((column * levels.length) / columns)
    const part = levels.slice(from, Math.max(from + 1, Math.floor(((column + 1) * levels.length) / columns)))
    if (part.length === 0) return 0
    return Math.round((part.reduce((sum, level) => sum + level, 0) / part.length / 100) * MIDDLE)
  })
}

/** The dots of the columns, as one path: each a line of no length with round ends. */
const dots = (columns: number[]) =>
  columns
    .flatMap((far, column) =>
      Array.from({ length: far * 2 + 1 }, (_, row) => `M${column * ACROSS + DOT / 2} ${(MIDDLE - far + row) * DOWN + DOT / 2}h0`),
    )
    .join("")

let sounding: HTMLAudioElement | null = null
/** Stops the sound that was playing, if another was. */
function takeTurn(audio: HTMLAudioElement) {
  if (sounding !== audio) sounding?.pause()
  sounding = audio
}

async function fetchLevels(url: string, signal: AbortSignal): Promise<LevelsResponse> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Could not read the clip's loudness (${response.status})`)
  return response.json()
}

export function SoundPlayer({
  url,
  levelsUrl,
  durationMs,
  label,
}: {
  url: string
  /** Where the sound's loudness is asked for. */
  levelsUrl: string
  /** How long it plays, where that is known before it is loaded. */
  durationMs: number | null
  /** What the sound is, for a screen reader: "Clip of scene 1". */
  label: string
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const wave = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(0)
  /* The link in use. The page is given a new signed link to the same sound
     each time it is refreshed, and changing the link would stop the sound,
     so the one it was started with is kept. */
  const [held, setHeld] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [failed, setFailed] = useState(false)
  const [at, setAt] = useState(0)
  /** Where the pointer has the place in the sound, while it is being dragged. */
  const [dragged, setDragged] = useState<number | null>(null)
  const [loadedSeconds, setLoadedSeconds] = useState(0)

  const total = durationMs ? durationMs / 1000 : loadedSeconds
  const shown = Math.min(dragged ?? at, total)
  const times = `${timeLabel(Math.floor(shown))} of ${timeLabel(Math.round(total))}`

  useEffect(() => {
    const el = wave.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      const { width } = entry.contentRect
      setColumns(columnsIn(width))
      if (width === 0) audio.current?.pause()
    })
    observer.observe(el)
    // A <details> that closes keeps the size of what is in it, so it is asked itself.
    const fold = el.closest("details")
    const folded = () => {
      if (!fold?.open) audio.current?.pause()
    }
    fold?.addEventListener("toggle", folded)
    return () => {
      observer.disconnect()
      fold?.removeEventListener("toggle", folded)
    }
  }, [])

  // The audio's own timeupdate comes four times a second, which is too few for the wave to fill evenly.
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = () => {
      if (audio.current) setAt(Math.floor(audio.current.currentTime * 20) / 20)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  const { data } = useQuery({
    queryKey: ["levels", levelsUrl],
    queryFn: ({ signal }) => fetchLevels(levelsUrl, signal),
    // Not for a clip that is folded away.
    enabled: columns > 0,
    staleTime: Infinity,
  })

  const heights = useMemo(() => reach(data?.levels ?? [], columns), [data, columns])
  const grid = useMemo(() => dots(Array.from({ length: columns }, () => MIDDLE)), [columns])
  const lit = useMemo(() => dots(heights), [heights])
  const passed = total > 0 ? Math.ceil((shown / total) * columns) : 0
  const heard = useMemo(() => dots(heights.slice(0, passed)), [heights, passed])

  const toggle = () => {
    const el = audio.current
    if (!el) return
    if (!el.paused) {
      el.pause()
      return
    }
    setFailed(false)
    setHeld(held ?? url)
    if (el.error) el.load()
    el.play().catch((failure: unknown) => {
      // Paused again, or folded away, before it began.
      if (failure instanceof DOMException && failure.name === "AbortError") return
      setFailed(true)
    })
  }

  const seek = (seconds: number) => {
    const to = Math.min(Math.max(seconds, 0), total)
    setDragged(null)
    setAt(to)
    setHeld(held ?? url)
    // Before the sound is loaded, this is where it will start.
    if (audio.current) audio.current.currentTime = to
  }

  const press = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === " ") toggle()
    else if (event.key in KEYS) seek(shown + KEYS[event.key])
    else return
    event.preventDefault()
  }

  const silent = () => {
    setPlaying(false)
    setWaiting(false)
  }

  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label={label} className="flex w-full items-center gap-3">
        <audio
          ref={audio}
          preload="none"
          src={held ?? url}
          onPlay={(event) => {
            takeTurn(event.currentTarget)
            setPlaying(true)
          }}
          onPlaying={() => setWaiting(false)}
          onWaiting={() => setWaiting(true)}
          onPause={silent}
          onEnded={(event) => {
            // Back to the start, ready to be heard again.
            event.currentTarget.currentTime = 0
            setAt(0)
            silent()
          }}
          onLoadedMetadata={(event) => {
            if (Number.isFinite(event.currentTarget.duration)) setLoadedSeconds(event.currentTarget.duration)
          }}
          onError={() => {
            silent()
            // The link may have run out: the next try takes the page's newest.
            setHeld(null)
            setFailed(true)
          }}
          className="hidden"
        />

        <Button
          size="icon"
          onClick={toggle}
          aria-label={playing ? "Pause" : "Play"}
          className="relative size-10 rounded-full bg-foreground text-background hover:bg-foreground/85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <span className="grid place-items-center *:[grid-area:1/1]">
            <PlayIcon weight="fill" className={cn(ICON, playing && GONE)} />
            <PauseIcon weight="fill" className={cn(ICON, !playing && GONE)} />
          </span>
          {/* Only for a wait long enough to notice. */}
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute -inset-1 rounded-full border-2 border-transparent border-t-foreground opacity-0 transition-opacity duration-150",
              waiting && "animate-spin opacity-100 delay-200",
            )}
          />
        </Button>

        <Slider.Root
          value={shown}
          min={0}
          max={total || 1}
          step={0.05}
          disabled={total === 0}
          onValueChange={setDragged}
          onValueCommitted={seek}
          className="group/wave min-w-0 flex-1"
        >
          {/* Taller than the dots, so that a finger finds it. */}
          <Slider.Control className="flex h-10 w-full cursor-pointer items-center select-none has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background data-disabled:cursor-default">
            <div ref={wave} className="relative w-full" style={{ height: HEIGHT }}>
              <svg
                aria-hidden
                width={Math.max(0, columns - 1) * ACROSS + DOT}
                height={HEIGHT}
                fill="none"
                strokeWidth={DOT}
                strokeLinecap="round"
                className="pointer-events-none absolute inset-y-0 left-0"
              >
                <path d={grid} className="stroke-foreground/8" />
                {/* Fades in when the loudness arrives. */}
                <path
                  key={data ? "wave" : "line"}
                  d={lit}
                  className="stroke-foreground/30 transition-[opacity,stroke] duration-200 ease-out group-hover/wave:stroke-foreground/45 starting:opacity-0"
                />
                <path d={heard} className="stroke-foreground" />
              </svg>
              <Slider.Thumb
                aria-label="Place in the sound"
                getAriaValueText={() => times}
                onKeyDown={press}
                className="h-full w-px outline-none"
              />
            </div>
          </Slider.Control>
        </Slider.Root>

        <span aria-hidden className="shrink-0 text-sm text-muted-foreground tabular-nums">
          <span className="text-foreground">{timeLabel(Math.floor(shown))}</span> / {timeLabel(Math.round(total))}
        </span>
      </div>
      {failed ? (
        <p role="alert" className="text-xs text-destructive">
          The sound could not be played. Try again, or reload the page.
        </p>
      ) : null}
    </div>
  )
}

/* Play and pause take each other's place: both are there, and one is faded
   and shrunk away. Someone who asked for less motion gets the fade. */
const ICON = "size-4.5 transition-[opacity,scale,filter] duration-300 ease-out-strong"
const GONE = "opacity-0 motion-safe:scale-25 motion-safe:blur-[4px]"
