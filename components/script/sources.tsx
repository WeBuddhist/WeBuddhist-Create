"use client"

import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { cn } from "cn"
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/ssr"

import { sourceAnchor } from "@/components/script/script-text"
import { citedKeys, readerLink, type ScriptSource } from "@/lib/script/rules"

/* The passages a script cites, in the order it first cites them, each
   under the number its marks carry in the text: the title of the
   passage's text, the passage's number within that text with a link to it
   on WeBuddhist, the library's own site (readerLink), and the passage as
   the library gave it when the script was written.

   A passage shows its first lines without being asked, so that a creator
   can run down the list and check each against the script. One that is
   longer has a button for the rest, which opens in place and at once:
   passages run from a line to a page, and a page unrolling is slower to
   read and no clearer. Any number can be open, since opening one must not
   move another that is being read.

   A row has two edges and no more. The numbers stand on the first, and
   everything else starts on the second, so the numbers can be run down on
   their own. Nothing boxes the list; a hairline tells its rows apart. */

/** How many lines of a passage show before it is opened: the 3 of line-clamp-3. */
const FIRST_LINES = 3

type Props = {
  body: string
  sources: ScriptSource[]
  /** The keys of the sources whose passages are shown whole. */
  open: string[]
  onOpenChange: (key: string, open: boolean) => void
  /** The source a mark in the script was last followed to, which is picked out from the rest. */
  marked: string | null
}

export function Sources({ body, sources, open, onOpenChange, marked }: Props) {
  const cited = citedKeys(body).flatMap((key) => sources.filter((source) => source.key === key))
  if (cited.length === 0) {
    return (
      <p className="text-sm text-pretty text-muted-foreground">
        This script cites no passage from the WeBuddhist library, so anything it says about a text is in its own words. Check those before
        you publish.
      </p>
    )
  }
  return (
    <ol className="flex flex-col divide-y">
      {cited.map((source, index) => (
        <Source
          key={source.key}
          source={source}
          number={index + 1}
          open={open.includes(source.key)}
          onOpenChange={(next) => onOpenChange(source.key, next)}
          marked={marked === source.key}
        />
      ))}
    </ol>
  )
}

type SourceProps = {
  source: ScriptSource
  number: number
  open: boolean
  onOpenChange: (open: boolean) => void
  marked: boolean
}

function Source({ source, number, open, onOpenChange, marked }: SourceProps) {
  const row = useRef<HTMLLIElement>(null)
  const passage = useRef<HTMLParagraphElement>(null)
  const [long, setLong] = useState(false)

  // Whether a passage runs past its first lines depends on the width it is set in, and is not known while its tab is hidden.
  useEffect(() => {
    const text = passage.current
    if (!text) return
    const observer = new ResizeObserver(() => setLong(text.scrollHeight > FIRST_LINES * parseFloat(getComputedStyle(text).lineHeight) + 1))
    observer.observe(text)
    return () => observer.disconnect()
  }, [])

  function toggle() {
    flushSync(() => onOpenChange(!open))
    // Closing a long passage from its end would leave the reader among later sources.
    if (open) row.current?.scrollIntoView({ block: "nearest", behavior: "instant" })
  }

  const id = sourceAnchor(source.key)
  return (
    <li
      ref={row}
      id={id}
      tabIndex={-1}
      data-marked={marked || undefined}
      className="flex scroll-mt-6 gap-2 px-2 py-4 text-sm outline-none data-marked:bg-muted/60"
    >
      <span className="w-5 shrink-0 font-medium text-primary tabular-nums">{number}</span>
      <div className="flex min-w-0 flex-1 flex-col items-start">
        <p className="font-medium text-pretty break-words">{source.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {source.reference ? (
            <>
              <span className="tabular-nums">{source.reference}</span>
              <span aria-hidden>·</span>
            </>
          ) : null}
          <a
            href={readerLink(source)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 py-1 text-primary underline-offset-2 outline-primary hover:underline focus-visible:outline-2"
          >
            Read on WeBuddhist
            <ArrowSquareOutIcon aria-hidden className="size-3.5" />
          </a>
        </p>
        <p
          ref={passage}
          id={`${id}-passage`}
          className={cn("mt-1 w-full leading-relaxed break-words whitespace-pre-line text-muted-foreground", !open && "line-clamp-3")}
        >
          {source.text}
        </p>
        {/* Its line is kept before the passage is measured, and for a short passage, unseen (and so out of the tab order
            and unread), so the row does not grow when the button turns out to be needed. */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-passage`}
          onClick={toggle}
          className={cn(
            "mt-1 py-1 text-xs font-medium underline-offset-2 outline-primary hover:underline focus-visible:outline-2",
            !long && "invisible",
          )}
        >
          {open ? "Show less" : "Show more"}
          <span className="sr-only"> of source {number}</span>
        </button>
      </div>
    </li>
  )
}
