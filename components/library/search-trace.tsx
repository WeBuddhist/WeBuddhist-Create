"use client"

import type { ReactNode } from "react"
import { BookOpenTextIcon, FunnelIcon, MagnifyingGlassIcon } from "@phosphor-icons/react"

import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"
import { isOver, type Search } from "@/components/script/use-generate"
import type { Cost } from "@/lib/library/search"

/* How a search of the WeBuddhist library is shown while it runs and after:
   a line for each stage, with what it came to behind it. The Write page
   shows the searches its agents make this way (components/script/script-chat.tsx),
   and the Library tool its own (components/library/library-search.tsx). */

export const count = (number: number, one: string) => `${number.toLocaleString("en")} ${one}${number === 1 ? "" : "s"}`

/** The steps as a list under a run's summary line. */
export function TraceSteps({ steps }: { steps: TraceStep[] }) {
  return (
    <Trace>
      {steps.map((step, index) => (
        <Step key={index} {...step} />
      ))}
    </Trace>
  )
}

/** A line of the run: what a stage came to, and behind it, when there is more, what it was. */
export type TraceStep = {
  icon: ReactNode
  title: string
  description?: string | null
  status?: "running" | "error"
  detail?: ReactNode
}

/* One search of the WeBuddhist library, a line for each of its stages as
   it is reached: the library is asked for each phrase, passages are chosen
   from what it matched, and those passages are read whole. Behind each
   line is what the stage came to, how many requests it sent to the
   library and how long it took. Where those requests went is not shown,
   and is not sent to the page. How many matches a phrase had is not shown
   either: a match is a spot in a text, not a passage, and the number read
   as more than it was. A phrase that matched nothing is said so. A stage
   that never ended, because the run stopped or the library did not
   answer, says so. */
export function searchLines(search: Search, running: boolean): TraceStep[] {
  const { matched, chosen, found } = search
  const going = !isOver(search) && running
  // Left where it was: the run ended under it, or the library stopped answering.
  const halted = search.unanswered || (!isOver(search) && !running)
  const waiting = going ? "running" : halted ? "error" : undefined
  // Every phrase went unanswered: there is nothing to choose from.
  const silent = matched !== null && matched.queries.every((query) => query.failed)
  // No phrase matched anything, so there is nothing to choose from either.
  const nothing = matched !== null && matched.queries.every((query) => query.hits === 0)

  const lines: TraceStep[] = [
    {
      icon: <MagnifyingGlassIcon />,
      status: matched ? (silent ? "error" : undefined) : waiting,
      title: silent
        ? "The WeBuddhist library did not answer"
        : matched || !waiting
          ? "Searched the WeBuddhist library"
          : going
            ? "Searching the WeBuddhist library"
            : search.unanswered
              ? "Could not reach the WeBuddhist library"
              : "Stopped searching the WeBuddhist library",
      description: matched || search.queries.length > 0 ? count((matched?.queries ?? search.queries).length, "phrase") : null,
      detail: matched ? (
        <>
          <Requests cost={matched} />
          <ul>
            {matched.queries.map((query) => (
              <li key={query.query}>
                <span className="text-foreground">{query.query}</span>
                {query.failed ? ": the library did not answer" : query.hits === 0 ? ": no text has these words" : null}
              </li>
            ))}
          </ul>
        </>
      ) : search.queries.length > 0 ? (
        <p>Phrases: {search.queries.join(", ")}</p>
      ) : (
        <p>The words searched for were not kept.</p>
      ),
    },
  ]

  if (matched && !silent) {
    lines.push({
      icon: <FunnelIcon />,
      status: chosen ? undefined : waiting,
      title: chosen
        ? chosen.passages > 0
          ? `Chose ${count(chosen.passages, "passage")} from ${count(chosen.texts, "text")}`
          : "Found no passage to read"
        : going
          ? "Choosing passages"
          : halted
            ? "Stopped choosing passages"
            : "Chose passages",
      description: nothing ? "no phrase matched" : null,
      detail: chosen ? <Requests cost={chosen} /> : null,
    })
  }

  if (found?.read.length || (chosen && chosen.passages > 0)) {
    lines.push({
      icon: <BookOpenTextIcon />,
      status: found ? undefined : waiting,
      title: found
        ? `Read ${count(found.read.length, "passage")}`
        : going
          ? `Reading ${count(chosen?.passages ?? 0, "passage")}`
          : "Stopped reading the passages",
      description: found ? (found.passages === 0 ? "nothing new" : `${found.passages.toLocaleString("en")} new`) : null,
      detail: found ? (
        <>
          <Requests cost={found} />
          <ol className="list-inside list-decimal">
            {found.read.map((passage) => (
              <li key={passage.key}>
                <span className="text-foreground">
                  {passage.title}
                  {passage.reference ? `, ${passage.reference}` : ""}
                </span>
                , found by “{passage.query}”{passage.fresh ? "" : ", seen in an earlier search"}
              </li>
            ))}
          </ol>
        </>
      ) : null,
    })
  }

  return lines
}

/** A line of the run, with what is behind it openable where there is anything. */
export function Step({ icon, title, description, status, detail }: TraceStep) {
  const line = (
    <TraceLine status={status}>
      <TraceIcon>{icon}</TraceIcon>
      <TraceTitle>{title}</TraceTitle>
      {description ? <TraceDescription>{description}</TraceDescription> : null}
    </TraceLine>
  )
  if (!detail) return line
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="flex flex-col gap-1.5 text-xs">{detail}</TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

/** How many requests a stage sent to the library, and how long the stage took. */
function Requests({ cost }: { cost: Cost }) {
  return (
    <p>
      {count(cost.requests, "request")} · {(cost.ms / 1000).toFixed(1)} s
    </p>
  )
}
