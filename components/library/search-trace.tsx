"use client"

import type { ReactNode } from "react"
import { useTranslations } from "next-intl"

import { BookOpenTextIcon, FunnelIcon, MagnifyingGlassIcon } from "@/components/icons"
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

/* The words are messages/<language>/library.json's, under "trace".
   searchLines is called inside other components' renders (the two above),
   once for each search, so it cannot read the messages itself: every
   line it returns is a small element that reads its own words where it is
   rendered (Say, and the details below). */
type Words = ReturnType<typeof useTranslations<"library.trace">>

function Say({ words }: { words: (t: Words) => ReactNode }) {
  return words(useTranslations("library.trace"))
}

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
  title: ReactNode
  description?: ReactNode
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

  const phrases = (matched?.queries ?? search.queries).length
  const searching = silent
    ? "noAnswer"
    : matched || !waiting
      ? "searched"
      : going
        ? "searching"
        : search.unanswered
          ? "unreachable"
          : "stoppedSearching"

  const lines: TraceStep[] = [
    {
      icon: <MagnifyingGlassIcon />,
      status: matched ? (silent ? "error" : undefined) : waiting,
      title: <Say words={(t) => t(searching)} />,
      description: matched || search.queries.length > 0 ? <Say words={(t) => t("phrases", { count: phrases })} /> : null,
      detail: matched ? (
        <Matched matched={matched} />
      ) : (
        <p>
          <Say
            words={(t) => (search.queries.length > 0 ? t("phraseList", { phrases: search.queries.join(t("separator")) }) : t("notKept"))}
          />
        </p>
      ),
    },
  ]

  if (matched && !silent) {
    const choosing = going ? "choosing" : halted ? "stoppedChoosing" : "chosePlain"
    lines.push({
      icon: <FunnelIcon />,
      status: chosen ? undefined : waiting,
      title: (
        <Say
          words={(t) =>
            chosen ? (chosen.passages > 0 ? t("chose", { passages: chosen.passages, texts: chosen.texts }) : t("foundNone")) : t(choosing)
          }
        />
      ),
      description: nothing ? <Say words={(t) => t("noMatch")} /> : null,
      detail: chosen ? <Requests cost={chosen} /> : null,
    })
  }

  if (found?.read.length || (chosen && chosen.passages > 0)) {
    lines.push({
      icon: <BookOpenTextIcon />,
      status: found ? undefined : waiting,
      title: (
        <Say
          words={(t) =>
            found ? t("read", { count: found.read.length }) : going ? t("reading", { count: chosen?.passages ?? 0 }) : t("stoppedReading")
          }
        />
      ),
      description: found ? <Say words={(t) => (found.passages === 0 ? t("nothingNew") : t("new", { count: found.passages }))} /> : null,
      detail: found ? <Read found={found} /> : null,
    })
  }

  return lines
}

/** Behind the first line: what the stage cost, and each phrase, with what became of one that brought nothing. */
function Matched({ matched }: { matched: NonNullable<Search["matched"]> }) {
  const t = useTranslations("library.trace")
  const phrase = (chunks: ReactNode) => <span className="text-foreground">{chunks}</span>
  return (
    <>
      <Requests cost={matched} />
      <ul>
        {matched.queries.map((query) => (
          <li key={query.query}>
            {query.failed
              ? t.rich("phraseUnanswered", { query: query.query, phrase })
              : query.hits === 0
                ? t.rich("phraseNothing", { query: query.query, phrase })
                : phrase(query.query)}
          </li>
        ))}
      </ul>
    </>
  )
}

/** Behind the last line: what the stage cost, and each passage read, with the phrase that found it. */
function Read({ found }: { found: NonNullable<Search["found"]> }) {
  const t = useTranslations("library.trace")
  const source = (chunks: ReactNode) => <span className="text-foreground">{chunks}</span>
  return (
    <>
      <Requests cost={found} />
      <ol className="list-inside list-decimal">
        {found.read.map((passage) => (
          <li key={passage.key}>
            {t.rich(passage.fresh ? "foundBy" : "foundByEarlier", {
              // A text's title and the passage's place in it are the library's own words, in the library's own order.
              source: passage.reference ? `${passage.title}, ${passage.reference}` : passage.title,
              query: passage.query,
              text: source,
            })}
          </li>
        ))}
      </ol>
    </>
  )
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
  const t = useTranslations("library.trace")
  return <p>{t("requests", { count: cost.requests, seconds: cost.ms / 1000 })}</p>
}
