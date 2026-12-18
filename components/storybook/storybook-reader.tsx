"use client"

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react"
import Link from "next/link"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CornersInIcon,
  CornersOutIcon,
  PauseIcon,
  PencilSimpleIcon,
  PlayIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
} from "@phosphor-icons/react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { bookFonts } from "@/components/storybook/fonts"
import { Narrator } from "@/components/storybook/narrator"
import { PageTurner } from "@/components/storybook/page-turner"
import { SaveAsPdf } from "@/components/storybook/save-as-pdf"
import { TurningBook } from "@/components/storybook/turning-book"
import { usePictures, useStorybook } from "@/components/storybook/use-storybook"
import type { StorybookView } from "@/lib/storybooks"
import { BOOK_RATIOS, readingFor } from "@/lib/storybook/rules"

/* The storybook as it is read: the closed book, its openings one at a time,
   and the closed book again, as large as the screen lets it be. Its pages turn as paper does
   (turning-book.tsx), by hand, with the buttons or with the arrow keys, and
   each is read aloud in the story's voice-over once it lies open
   (narrator.ts), or the book reads itself from where it is to the end. */
export function StorybookReader({ storybook: initial }: { storybook: StorybookView }) {
  const { id, book, pictures, readings, scriptId } = useStorybook(initial)
  const pictureOf = usePictures(pictures)
  const root = useRef<HTMLDivElement>(null)
  const sound = useRef<HTMLAudioElement>(null)
  const { full, possible } = useFullScreen()
  const narrow = useMedia("(width < 40rem)")
  const calm = useMedia("(prefers-reduced-motion: reduce)")

  const pages = book.openings.length
  // The closed book is a place at either end.
  const last = pages + 1
  const [turner] = useState(() => new PageTurner(last))
  const [narrator] = useState(() => new Narrator(turner))
  const { wanted } = useSyncExternalStore(turner.subscribe, turner.read, turner.read)
  const { voice, playing, failed } = useSyncExternalStore(narrator.subscribe, narrator.read, narrator.read)
  const going = Math.min(wanted, last)
  const spoken = book.openings.some((opening) => readingFor(opening, readings))

  useEffect(() => {
    // There is none at the covers, which are not read.
    const openingAt = (place: number) => book.openings[place - 1]
    narrator.configure({
      last,
      soundOf: (place) => (openingAt(place) ? (readingFor(openingAt(place), readings)?.url ?? null) : null),
      wordsAt: (place) => openingAt(place)?.text ?? "",
    })
    turner.configure({ last, calm })
  }, [narrator, turner, book, readings, last, calm])

  useEffect(() => {
    const leave = sound.current ? narrator.attach(sound.current) : undefined
    return () => {
      leave?.()
      turner.halt()
    }
  }, [narrator, turner])

  useEffect(() => {
    const turn = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const by = event.key === "ArrowRight" || event.key === "PageDown" ? 1 : event.key === "ArrowLeft" || event.key === "PageUp" ? -1 : 0
      if (by === 0) return
      event.preventDefault()
      turner.goTo(turner.read().wanted + by)
    }
    window.addEventListener("keydown", turn)
    return () => window.removeEventListener("keydown", turn)
  }, [turner])

  // As large as leaves room for the studio's header, the title and the buttons, or full screen for the buttons alone.
  const widest = `calc((100svh - ${full ? "8rem" : "14rem"}) * ${BOOK_RATIOS[book.format]})`
  return (
    <div
      ref={root}
      className={cn("flex flex-1 flex-col gap-4 bg-background", full && "justify-center overflow-x-clip overflow-y-auto p-4", bookFonts)}
    >
      <header
        className={cn("mx-auto flex w-full flex-wrap items-center justify-between gap-3 sm:max-w-(--widest)", full && "sr-only")}
        style={{ "--widest": widest } as CSSProperties}
      >
        <h1 className="min-w-0 font-heading text-lg font-semibold tracking-tight break-words">
          {book.cover.title.trim() || "Untitled storybook"}
        </h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" render={<Link href={`/studio/script/storybooks/${id}`} />} nativeButton={false}>
            <PencilSimpleIcon data-icon="inline-start" />
            Edit
          </Button>
          <SaveAsPdf book={book} pictureOf={pictureOf} />
        </div>
      </header>

      <div className="mx-auto w-full sm:max-w-(--widest)" style={{ "--widest": widest } as CSSProperties}>
        <TurningBook turner={turner} narrow={narrow} book={book} pictureOf={pictureOf} />
      </div>

      <div
        className="mx-auto grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 sm:max-w-(--widest)"
        style={{ "--widest": widest } as CSSProperties}
      >
        <div>
          {spoken ? (
            <Button
              size="lg"
              onClick={() => (playing ? narrator.pause() : narrator.play())}
              aria-label={playing ? "Pause" : "Read to me"}
              className="max-sm:size-9 max-sm:p-0!"
            >
              {playing ? <PauseIcon weight="fill" data-icon="inline-start" /> : <PlayIcon weight="fill" data-icon="inline-start" />}
              {/* Both words take the room of the longer, so the button keeps its size. */}
              <span aria-hidden className="grid text-start *:[grid-area:1/1] max-sm:hidden">
                <span className={cn(playing && "invisible")}>Read to me</span>
                <span className={cn(!playing && "invisible")}>Pause</span>
              </span>
            </Button>
          ) : null}
        </div>
        <nav aria-label="Turn the pages" className="flex items-center justify-center sm:gap-3">
          <Button
            variant="outline"
            size="icon-lg"
            disabled={going === 0}
            onClick={() => turner.goTo(going - 1)}
            aria-label="The page before"
          >
            <ArrowLeftIcon />
          </Button>
          <p role="status" className="min-w-28 text-center text-sm text-muted-foreground tabular-nums">
            {going === 0 ? "Cover" : going === last ? "The end" : `Page ${going} of ${pages}`}
          </p>
          <Button
            variant="outline"
            size="icon-lg"
            disabled={going === last}
            onClick={() => turner.goTo(going + 1)}
            aria-label="The next page"
          >
            <ArrowRightIcon />
          </Button>
        </nav>
        <div className="flex items-center justify-end">
          {spoken ? (
            <Button variant="ghost" size="icon-lg" onClick={() => narrator.setVoice(!voice)} aria-pressed={voice} aria-label="Voice">
              {voice ? <SpeakerHighIcon /> : <SpeakerSlashIcon />}
            </Button>
          ) : null}
          {possible ? (
            <Button
              variant="ghost"
              size="icon-lg"
              onClick={() => void (full ? document.exitFullscreen() : root.current?.requestFullscreen())?.catch(() => undefined)}
              aria-label={full ? "Leave full screen" : "Full screen"}
            >
              {full ? <CornersInIcon /> : <CornersOutIcon />}
            </Button>
          ) : (
            // Only the browser knows whether it can go full screen: its place is kept until then (and where it cannot), so the voice beside it does not move.
            <span aria-hidden className="size-9" />
          )}
        </div>
      </div>

      {failed ? (
        <p role="alert" className="text-center text-sm text-destructive">
          The voice could not be played. Try again, or reload the page.
        </p>
      ) : null}
      {!spoken && scriptId ? (
        <p className={cn("text-center text-sm text-pretty text-muted-foreground", full && "sr-only")}>
          This book has no voice yet.{" "}
          <Link href={`/studio/script/${scriptId}`} className="underline underline-offset-4 hover:text-foreground">
            Record the story&apos;s voice-over
          </Link>{" "}
          to have it read aloud.
        </p>
      ) : null}
      <audio ref={sound} preload="none" className="hidden" />
    </div>
  )
}

/** Whether the window answers to a media query. No, on the server. */
function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", changed)
      return () => list.removeEventListener("change", changed)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

const listen = (changed: () => void) => {
  document.addEventListener("fullscreenchange", changed)
  return () => document.removeEventListener("fullscreenchange", changed)
}

/** Whether the page is full screen, and whether this browser can do that. */
function useFullScreen() {
  const full = useSyncExternalStore(
    listen,
    () => document.fullscreenElement !== null,
    () => false,
  )
  const possible = useSyncExternalStore(
    listen,
    () => document.fullscreenEnabled === true,
    () => false,
  )
  return { full, possible }
}
