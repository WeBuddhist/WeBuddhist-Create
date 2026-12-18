"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { cn } from "cn"
import { ArrowSquareOutIcon, CopyIcon, PenNibIcon } from "@phosphor-icons/react"

import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import type { FoundPassage } from "@/lib/script/agents/finder"
import { citationText, encodePassageRef, readerLink } from "@/lib/script/rules"

/** How many lines of a passage show before it is opened: the 3 of line-clamp-3. */
const FIRST_LINES = 3

/* One passage the Library tool found, laid out as a script's sources are
   (components/script/sources.tsx): the number on its own edge, then the
   title of the text, the passage's place in it with the way to read it on
   WeBuddhist, why it was chosen, and its first lines, with a button for
   the rest when there is more. Under it what can be done with it: copy it
   as a citation, or write a story from it. */
export function PassageCard({ passage, number }: { passage: FoundPassage; number: number }) {
  const text = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)
  const id = `passage-${number}`

  // Whether a passage runs past its first lines depends on the width it is set in.
  useEffect(() => {
    const words = text.current
    if (!words) return
    const observer = new ResizeObserver(() =>
      setLong(words.scrollHeight > FIRST_LINES * parseFloat(getComputedStyle(words).lineHeight) + 1),
    )
    observer.observe(words)
    return () => observer.disconnect()
  }, [])

  return (
    <li className="flex gap-2 px-2 py-4 text-sm">
      <span className="w-5 shrink-0 font-medium text-primary tabular-nums">{number}</span>
      <div className="flex min-w-0 flex-1 flex-col items-start">
        <p className="font-medium text-pretty break-words">{passage.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {passage.reference ? (
            <>
              <span className="tabular-nums">{passage.reference}</span>
              <span aria-hidden>·</span>
            </>
          ) : null}
          <a
            href={readerLink(passage)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 py-1 text-primary underline-offset-2 outline-primary hover:underline focus-visible:outline-2"
          >
            Read on WeBuddhist
            <ArrowSquareOutIcon aria-hidden className="size-3.5" />
          </a>
        </p>
        {passage.why ? <p className="mt-1 text-pretty">{passage.why}</p> : null}
        <p
          ref={text}
          id={`${id}-text`}
          className={cn("mt-2 w-full leading-relaxed break-words whitespace-pre-line text-muted-foreground", !open && "line-clamp-3")}
        >
          {passage.text}
        </p>
        {/* Kept in its place and unseen for a short passage, so the row does not grow when the button turns out to be needed. */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-text`}
          onClick={() => setOpen(!open)}
          className={cn(
            "mt-1 py-1 text-xs font-medium underline-offset-2 outline-primary hover:underline focus-visible:outline-2",
            !long && "invisible",
          )}
        >
          {open ? "Show less" : "Show more"}
          <span className="sr-only"> of passage {number}</span>
        </button>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void copy(passage)}>
            <CopyIcon data-icon="inline-start" />
            Copy citation
          </Button>
          <Button
            variant="ghost"
            size="sm"
            render={<Link href={`/studio/script?passage=${encodeURIComponent(encodePassageRef(passage))}`} />}
            nativeButton={false}
          >
            <PenNibIcon data-icon="inline-start" />
            Write a story from this
          </Button>
        </div>
      </div>
    </li>
  )
}

async function copy(passage: FoundPassage) {
  try {
    await navigator.clipboard.writeText(citationText(passage))
    toast.add({ type: "success", title: "Copied", description: "The passage is on your clipboard, with its source and a link to read it." })
  } catch {
    toast.add({
      type: "error",
      title: "Could not copy",
      description: "The browser did not allow it. Select the passage and copy it by hand.",
    })
  }
}
