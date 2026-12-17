"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { FilePdfIcon } from "@phosphor-icons/react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { bookFonts } from "@/components/storybook/fonts"
import { CoverView, OpeningView } from "@/components/storybook/opening"
import type { MediaView } from "@/lib/media-rules"
import { PAGE_RATIOS, type Book } from "@/lib/storybook/rules"

/* The book as a PDF: the browser's own "Save as PDF", given the whole book
   and nothing else of the page. The pages are put off the side of the
   screen at the size they are printed at, their faces and pictures waited
   for, and the print window opened; once it closes they are taken away.
   An opening is one wide page of the PDF, the cover one of half the width
   (or, in a browser that has one size of page only, centred on a wide one). */

const PAGE_WIDTH = 768

const printRules = (height: number) => `
@page { size: ${PAGE_WIDTH * 2}px ${height}px; margin: 0 }
@page cover { size: ${PAGE_WIDTH}px ${height}px; margin: 0 }
[data-print-book] { position: fixed; top: 0; left: -10000px; width: ${PAGE_WIDTH * 2}px; print-color-adjust: exact; -webkit-print-color-adjust: exact }
[data-print-book] > div { width: ${PAGE_WIDTH * 2}px; height: ${height}px; overflow: hidden; break-after: page; break-inside: avoid }
[data-print-book] > div:last-of-type { break-after: auto }
[data-print-book] > div:first-of-type { page: cover; width: ${PAGE_WIDTH}px; margin-inline: auto }
@media print {
  html, body { display: block; height: auto; min-height: 0; margin: 0; background: none }
  body > *:not([data-print-book]) { display: none !important }
  [data-print-book] { position: static; width: auto }
}`

export function SaveAsPdf({
  book,
  pictureOf,
  before,
  variant = "outline",
}: {
  book: Book
  pictureOf: (id: string | null) => MediaView | null
  /** Waited for first. */
  before?: () => Promise<unknown>
  variant?: "outline" | "default"
}) {
  const [printing, setPrinting] = useState(false)
  return (
    <>
      <Button
        variant={variant}
        disabled={printing}
        onClick={async () => {
          await before?.()
          setPrinting(true)
        }}
      >
        {printing ? <Spinner data-icon="inline-start" /> : <FilePdfIcon data-icon="inline-start" />}
        Save as PDF
      </Button>
      {printing ? createPortal(<PrintedBook book={book} pictureOf={pictureOf} onDone={() => setPrinting(false)} />, document.body) : null}
    </>
  )
}

const settled = (image: HTMLImageElement) => image.decode().catch(() => undefined)
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

function PrintedBook({ book, pictureOf, onDone }: { book: Book; pictureOf: (id: string | null) => MediaView | null; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  // The props of the render it opened with: a later render must not open the window again.
  const [opened] = useState({ title: book.cover.title.trim() || "Storybook", onDone })

  useEffect(() => {
    let gone = false
    const pageTitle = document.title
    const finish = () => opened.onDone()
    void (async () => {
      await Promise.all([...(root.current?.querySelectorAll("img") ?? [])].map(settled))
      // The faces the pages asked for, then a moment for the words to be fitted in them.
      await nextFrame()
      await document.fonts.ready
      await nextFrame()
      await nextFrame()
      if (gone) return
      window.addEventListener("afterprint", finish, { once: true })
      // The name the browser offers for the file. Some browsers read it only after print() is back.
      document.title = opened.title
      window.print()
    })()
    return () => {
      gone = true
      document.title = pageTitle
      window.removeEventListener("afterprint", finish)
    }
  }, [opened])

  return (
    <div ref={root} data-print-book aria-hidden className={bookFonts}>
      <style>{printRules(PAGE_WIDTH / PAGE_RATIOS[book.format])}</style>
      <div>
        <CoverView whole={book} cover={book.cover} picture={pictureOf(book.cover.pictureId)} />
      </div>
      {book.openings.map((opening) => (
        <div key={opening.id}>
          <OpeningView whole={book} opening={opening} picture={pictureOf(opening.pictureId)} />
        </div>
      ))}
    </div>
  )
}
