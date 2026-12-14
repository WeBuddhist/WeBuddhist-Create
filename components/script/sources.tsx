"use client"

import { useState, useSyncExternalStore } from "react"
import { cn } from "cn"
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/ssr"

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { sourceAnchor } from "@/components/script/script-text"
import { citedKeys, readerLink, type ScriptSource } from "@/lib/script/rules"

/* The passages a script cites, in the order it first cites them, each
   under the number its marks carry in the text. They are an accordion: a
   row is the title of the passage's text, and under it the passage's
   number within that text and a link to it on WeBuddhist, the library's
   own site (readerLink). Opened, a row is the passage whole, as the
   library gave it when the script was written.

   A row has two edges and no more. The numbers stand on the first, which
   is the edge of the heading above the list. The title, the line under it
   and the passage all start on the second, a number's width in (INSET),
   so a title that runs to a second line still reads as one name and the
   numbers can be run down on their own. Rows are told apart by the space
   around them and a hairline, and nothing boxes the list.

   The link is under the row's name and not inside it: a row's name is the
   button that opens it, and a link cannot sit in a button.

   Every row begins closed, and one is open at a time. A mark in the
   script links to its source by the address's fragment, and the source
   the address names is the one opened. */

/** Past the column the numbers stand in: its width (w-5) and the gap after it (gap-2). */
const INSET = "ps-7"

type Props = {
  body: string
  sources: ScriptSource[]
}

const onFragment = (changed: () => void) => {
  window.addEventListener("hashchange", changed)
  return () => window.removeEventListener("hashchange", changed)
}

export function Sources({ body, sources }: Props) {
  const cited = citedKeys(body).flatMap((key) => sources.filter((source) => source.key === key))
  const [open, setOpen] = useState<string[]>([])

  // The source the address names, if it names one. Opening it is an answer
  // to the address changing, so it is done while rendering and not in an effect.
  const fragment = useSyncExternalStore(
    onFragment,
    () => window.location.hash,
    () => "",
  )
  const named = cited.find((source) => fragment === `#${sourceAnchor(source.key)}`)?.key ?? null
  const [shown, setShown] = useState<string | null>(null)
  if (named !== shown) {
    setShown(named)
    if (named) setOpen([named])
  }

  if (cited.length === 0) {
    return (
      <p className="pt-2 text-sm text-pretty text-muted-foreground">
        This script cites no passage from the WeBuddhist library, so anything it says about a text is in its own words. Check those before
        you publish.
      </p>
    )
  }
  return (
    <Accordion value={open} onValueChange={setOpen}>
      {cited.map((source, index) => (
        <AccordionItem key={source.key} value={source.key} id={sourceAnchor(source.key)} className="scroll-mt-24 lg:scroll-mt-6">
          <AccordionTrigger className="gap-3 pt-3 pb-0 text-sm hover:no-underline">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="w-5 shrink-0 text-primary tabular-nums">{index + 1}</span>
              <span className="min-w-0 text-pretty break-words group-hover/accordion-trigger:underline">{source.title}</span>
            </span>
          </AccordionTrigger>
          <p className={cn("flex flex-wrap items-center gap-x-2 pb-2 text-xs text-muted-foreground", INSET)}>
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
          <AccordionContent className={cn("pb-3 text-sm", INSET)}>
            <p className="leading-relaxed break-words whitespace-pre-line text-muted-foreground">{source.text}</p>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  )
}
