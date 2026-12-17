"use client"

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react"
import { preload } from "react-dom"
import Link from "next/link"
import { ArrowLeftIcon, ArrowRightIcon, CornersInIcon, CornersOutIcon, PencilSimpleIcon } from "@phosphor-icons/react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { bookFonts } from "@/components/storybook/fonts"
import { CoverView, OpeningView } from "@/components/storybook/opening"
import { SaveAsPdf } from "@/components/storybook/save-as-pdf"
import { usePictures, useStorybook } from "@/components/storybook/use-storybook"
import type { StorybookView } from "@/lib/storybooks"
import { BOOK_RATIOS } from "@/lib/storybook/rules"

/* The storybook as it is read: the cover, then an opening at a time,
   turned with the buttons or the arrow keys, as large as the screen lets
   it be. On a phone the two pages of an opening stand one under the other. */
export function StorybookReader({ storybook: initial }: { storybook: StorybookView }) {
  const { id, book, pictures } = useStorybook(initial)
  const pictureOf = usePictures(pictures)
  const [wanted, setPlace] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const { full, possible } = useFullScreen()

  // Place 0 is the cover. The book may have got shorter since.
  const last = book.openings.length
  const place = Math.min(wanted, last)
  const opening = place === 0 ? null : book.openings[place - 1]

  useEffect(() => {
    const turn = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const by = event.key === "ArrowRight" || event.key === "PageDown" ? 1 : event.key === "ArrowLeft" || event.key === "PageUp" ? -1 : 0
      if (by === 0) return
      event.preventDefault()
      setPlace((now) => Math.max(0, Math.min(last, now + by)))
    }
    window.addEventListener("keydown", turn)
    return () => window.removeEventListener("keydown", turn)
  }, [last])

  // The next page's picture is asked for while this one is read.
  const next = pictureOf(book.openings[place]?.pictureId ?? null)
  if (next?.url) preload(next.url, { as: "image" })

  // As large as leaves room for the studio's header, the title and the buttons, or full screen for the buttons alone.
  const widest = `calc((100svh - ${full ? "7rem" : "14rem"}) * ${BOOK_RATIOS[book.format]})`
  return (
    <div ref={root} className={cn("flex flex-1 flex-col gap-4 bg-background", full && "justify-center overflow-y-auto p-4", bookFonts)}>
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

      <div className="mx-auto w-full outline-1 outline-border sm:max-w-(--widest)" style={{ "--widest": widest } as CSSProperties}>
        <div key={place} className="motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in-0">
          {opening ? (
            <OpeningView whole={book} opening={opening} picture={pictureOf(opening.pictureId)} stacks />
          ) : (
            <CoverView whole={book} cover={book.cover} picture={pictureOf(book.cover.pictureId)} />
          )}
        </div>
      </div>

      <nav aria-label="Turn the pages" className="flex items-center justify-center gap-3">
        <Button variant="outline" size="icon-lg" disabled={place === 0} onClick={() => setPlace(place - 1)} aria-label="The page before">
          <ArrowLeftIcon />
        </Button>
        <p role="status" className="min-w-28 text-center text-sm text-muted-foreground tabular-nums">
          {place === 0 ? "Cover" : `Page ${place} of ${last}`}
        </p>
        <Button variant="outline" size="icon-lg" disabled={place === last} onClick={() => setPlace(place + 1)} aria-label="The next page">
          <ArrowRightIcon />
        </Button>
        {possible ? (
          <Button
            variant="ghost"
            size="icon-lg"
            onClick={() => void (full ? document.exitFullscreen() : root.current?.requestFullscreen())?.catch(() => undefined)}
            aria-label={full ? "Leave full screen" : "Full screen"}
          >
            {full ? <CornersInIcon /> : <CornersOutIcon />}
          </Button>
        ) : null}
      </nav>
    </div>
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
