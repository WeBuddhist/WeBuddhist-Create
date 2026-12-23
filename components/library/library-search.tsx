"use client"

import { useEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"

import { ArrowCounterClockwiseIcon, BooksIcon, ChatTextIcon, MagnifyingGlassIcon, WarningCircleIcon } from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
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
import { searchLines, TraceSteps, type TraceStep } from "@/components/library/search-trace"
import { PassageCard } from "@/components/library/passage-card"
import { PromptInput } from "@/components/script/prompt-input"
import { isOver, readLines, takeSearch, type Search } from "@/components/script/use-generate"
import type { FindLine } from "@/app/api/library/find/route"
import { creditsChanged } from "@/lib/credits/changed"
import type { FoundPassage } from "@/lib/script/agents/finder"
import { MAX_PROMPT_LENGTH } from "@/lib/script/rules"

type Props = {
  /** False where the deployment has no model to search with. */
  modelReady: boolean
  /** False where the deployment cannot reach the WeBuddhist library. */
  libraryReady: boolean
}

/* Things to look for. Each has two lines in the messages ("search.suggestions"):
   the short one is the button, the long one is what it puts in the box. */
const suggestions = ["anger", "impermanence", "kindness", "patience"] as const

const HELP = "library-question-help"

type Found = {
  question: string
  phase: "searching" | "done" | "failed"
  searches: Search[]
  passages: FoundPassage[]
  /** When nothing was chosen: what the WeBuddhist library had, or what to ask instead. */
  note: string | null
  message: string | null
}

/* The Library tool: ask in your own words, get passages of the WeBuddhist
   library to quote. The question and the box to answer it in stand at the
   top of the page, before a search and after. Before, a few things to
   look for are under the box; after, the search is: one line for what it
   did (the searches behind a caret, as the Write page shows them), then
   the passages, each with its source, a line on why it answers, and the
   way to copy it or write a story from it.

   A search lives on this page only. Asking again replaces it, and leaving
   the page stops it. */
export function LibrarySearch({ modelReady, libraryReady }: Props) {
  const t = useTranslations("library.search")
  const [question, setQuestion] = useState("")
  const [found, setFound] = useState<Found | null>(null)
  const listening = useRef<AbortController | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => () => listening.current?.abort(), [])

  const unavailable = !modelReady || !libraryReady
  const busy = found?.phase === "searching"

  async function search(asked: string) {
    listening.current?.abort()
    const abort = new AbortController()
    listening.current = abort
    let now: Found = { question: asked, phase: "searching", searches: [], passages: [], note: null, message: null }
    const show = (next: Found) => {
      now = next
      if (!abort.signal.aborted) setFound(next)
    }
    show(now)

    try {
      const response = await fetch("/api/library/find", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: asked }),
        signal: abort.signal,
      })
      if (!response.ok || !response.body) {
        const refusal = (await response.json().catch(() => null)) as { message?: string } | null
        return show({ ...now, phase: "failed", message: refusal?.message ?? t("notStarted", { status: response.status }) })
      }
      const ended = await readLines<FindLine>(response.body, (line) => {
        if (line.type === "done") show({ ...now, phase: "done", passages: line.passages, note: line.note })
        else if (line.type === "failed") show({ ...now, phase: "failed", message: line.message })
        else if (line.type !== "text") show({ ...now, searches: takeSearch(now.searches, line) })
        return line.type === "done" || line.type === "failed"
      })
      if (!ended) show({ ...now, phase: "failed", message: t("connectionLost") })
    } catch {
      if (!abort.signal.aborted) show({ ...now, phase: "failed", message: t("connectionLost") })
    } finally {
      // A search takes a credit as it starts, and gives it back if it fails.
      creditsChanged()
    }
  }

  const send = () => {
    const asked = question.trim().slice(0, MAX_PROMPT_LENGTH)
    if (asked) void search(asked)
  }
  /** Puts a question in the box, for the creator to change or send. */
  const offer = (text: string) => {
    setQuestion(text)
    box.current?.focus()
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">{t("title")}</h1>
        {found ? null : <p className="max-w-prose text-sm text-pretty text-muted-foreground">{t("intro")}</p>}
      </div>

      <div className="flex flex-col gap-2">
        {!modelReady ? (
          <Alert>
            <WarningCircleIcon />
            <AlertTitle>{t("noModel.title")}</AlertTitle>
            <AlertDescription>{t("noModel.body")}</AlertDescription>
          </Alert>
        ) : !libraryReady ? (
          <Alert>
            <BooksIcon />
            <AlertTitle>{t("noLibrary.title")}</AlertTitle>
            <AlertDescription>{t("noLibrary.body")}</AlertDescription>
          </Alert>
        ) : null}
        <PromptInput
          id="library-question"
          label={t("label")}
          sendLabel={t("send")}
          busyLabel={t("busy")}
          prompt={question}
          onPrompt={setQuestion}
          onSend={send}
          busy={busy}
          unavailable={unavailable}
          placeholder={t("placeholder")}
          describedBy={HELP}
          textareaRef={box}
        />
        <p id={HELP} className="text-xs text-pretty text-muted-foreground">
          {t("help")}
        </p>
      </div>

      {found ? (
        <Results found={found} onAgain={() => void search(found.question)} />
      ) : (
        <ul aria-label={t("suggestionsLabel")} className="flex flex-wrap gap-2">
          {suggestions.map((suggestion) => (
            <li key={suggestion}>
              <Button variant="outline" size="sm" disabled={unavailable} onClick={() => offer(t(`suggestions.${suggestion}.question`))}>
                {t(`suggestions.${suggestion}.label`)}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** What came of a search: what it did, then the passages, or why there are none. */
function Results({ found, onAgain }: { found: Found; onAgain: () => void }) {
  const t = useTranslations("library.search")
  const tActions = useTranslations("common.actions")
  const running = found.phase === "searching"
  return (
    <section aria-label={t("results")} aria-busy={running} className="flex flex-col gap-4">
      <Run found={found} />

      {found.phase === "failed" ? (
        <>
          <Alert variant="destructive">
            <WarningCircleIcon />
            <AlertTitle>{t("failed")}</AlertTitle>
            <AlertDescription>{found.message}</AlertDescription>
          </Alert>
          <div>
            <Button variant="outline" size="sm" onClick={onAgain}>
              <ArrowCounterClockwiseIcon data-icon="inline-start" />
              {tActions("tryAgain")}
            </Button>
          </div>
        </>
      ) : found.phase === "done" && found.passages.length === 0 ? (
        <p role="status" className="text-sm text-pretty text-muted-foreground">
          {found.note ?? t("nothing")}
        </p>
      ) : found.passages.length > 0 ? (
        <ol className="flex max-w-3xl flex-col divide-y">
          {found.passages.map((passage, index) => (
            <PassageCard key={passage.key} passage={passage} number={index + 1} />
          ))}
        </ol>
      ) : null}
    </section>
  )
}

/* What the search did, as one line with its steps behind a caret: while it
   runs, the step it is at; once over, what it came to. */
function Run({ found }: { found: Found }) {
  const t = useTranslations("library.search.steps")
  const running = found.phase === "searching"
  const steps: TraceStep[] = [
    { icon: <ChatTextIcon />, title: t("readQuestion") },
    ...found.searches.flatMap((search) => searchLines(search, running)),
  ]
  if (running && found.searches.every(isOver)) {
    steps.push({
      icon: <BooksIcon />,
      status: "running",
      title: found.searches.length === 0 ? t("choosingSearch") : t("choosingPassages"),
    })
  }
  const last = steps[steps.length - 1]
  const halted = steps.find((step) => step.status === "error")
  const summary: TraceStep =
    last.status === "running"
      ? last
      : halted
        ? halted
        : {
            icon: <MagnifyingGlassIcon />,
            title: t("searched"),
            description: found.phase === "done" ? t("passages", { count: found.passages.length }) : null,
          }

  return (
    <Trace>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine status={summary.status}>
            <TraceIcon>{summary.icon}</TraceIcon>
            <TraceTitle>{summary.title}</TraceTitle>
            {summary.description ? <TraceDescription>{summary.description}</TraceDescription> : null}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent keepMounted className="py-0.5">
          <TraceSteps steps={steps} />
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
