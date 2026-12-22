"use client"

import { useEffect, useRef, useState } from "react"

import { ArrowCounterClockwiseIcon, BooksIcon, ChatTextIcon, MagnifyingGlassIcon, PenNibIcon, WarningCircleIcon } from "@/components/icons"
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
import { count, searchLines, TraceSteps, type TraceStep } from "@/components/library/search-trace"
import { PassageCard } from "@/components/library/passage-card"
import { PromptInput } from "@/components/script/prompt-input"
import { isOver, readLines, takeSearch, type Search } from "@/components/script/use-generate"
import { HowItWorks, type Step } from "@/components/studio/how-it-works"
import type { FindLine } from "@/app/api/library/find/route"
import type { FoundPassage } from "@/lib/script/agents/finder"
import { MAX_PROMPT_LENGTH } from "@/lib/script/rules"

type Props = {
  /** False where the deployment has no model to search with. */
  modelReady: boolean
  /** False where the deployment cannot reach the WeBuddhist library. */
  libraryReady: boolean
}

/* Things to look for: the short one is the button, the long one is what it puts in the box. */
const suggestions = [
  { label: "What the Buddha said about anger", question: "What did the Buddha say about anger?" },
  { label: "Verses on impermanence", question: "Short verses on impermanence I could read at the end of a video" },
  { label: "Loving-kindness", question: "Teachings on loving-kindness toward people who have hurt us" },
  { label: "Patience", question: "Passages on patience, for a talk to children" },
]

const HELP = "library-question-help"

/* What the tool does, shown until the first search. */
const STEPS: Step[] = [
  { icon: MagnifyingGlassIcon, title: "Ask in your own words", line: "A teaching, a theme, a saying you half remember, in any language." },
  {
    icon: BooksIcon,
    title: "The WeBuddhist library is searched",
    line: "The passages that answer are chosen for you, each with its source and why it fits.",
  },
  {
    icon: PenNibIcon,
    title: "Quote it, or build on it",
    line: "Copy a passage as a citation, or take it to Write and have a story written from it.",
  },
]

type Found = {
  question: string
  phase: "searching" | "done" | "failed"
  searches: Search[]
  passages: FoundPassage[]
  /** When nothing was chosen: what the WeBuddhist library had, or what to ask instead. */
  note: string | null
  message: string | null
}

const CONNECTION = "The connection was lost before the search finished. Check that you are online and try again."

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
        return show({ ...now, phase: "failed", message: refusal?.message ?? `The search could not be started (${response.status}).` })
      }
      const ended = await readLines<FindLine>(response.body, (line) => {
        if (line.type === "done") show({ ...now, phase: "done", passages: line.passages, note: line.note })
        else if (line.type === "failed") show({ ...now, phase: "failed", message: line.message })
        else if (line.type !== "text") show({ ...now, searches: takeSearch(now.searches, line) })
        return line.type === "done" || line.type === "failed"
      })
      if (!ended) show({ ...now, phase: "failed", message: CONNECTION })
    } catch {
      if (!abort.signal.aborted) show({ ...now, phase: "failed", message: CONNECTION })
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
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">What are you looking for?</h1>
        {found ? null : (
          <p className="max-w-prose text-sm text-pretty text-muted-foreground">
            Ask in your own words: a teaching, a theme, a saying you half remember. You get passages from the WeBuddhist library, each with
            its source, ready to quote or to build a story on.
          </p>
        )}
      </div>

      {found ? null : (
        <HowItWorks tool="library" id="how-the-library-works" heading="Passages to quote, with their sources" steps={STEPS} />
      )}

      <div className="flex flex-col gap-2">
        {!modelReady ? (
          <Alert>
            <WarningCircleIcon />
            <AlertTitle>The WeBuddhist library cannot be searched here yet</AlertTitle>
            <AlertDescription>This deployment has no AI model set up. Nothing is wrong with your account.</AlertDescription>
          </Alert>
        ) : !libraryReady ? (
          <Alert>
            <BooksIcon />
            <AlertTitle>The WeBuddhist library is not connected here</AlertTitle>
            <AlertDescription>Passages can be found once it is. Nothing is wrong with your account.</AlertDescription>
          </Alert>
        ) : null}
        <PromptInput
          id="library-question"
          label="What you are looking for"
          sendLabel="Search the WeBuddhist library"
          busyLabel="Searching the WeBuddhist library"
          prompt={question}
          onPrompt={setQuestion}
          onSend={send}
          busy={busy}
          unavailable={unavailable}
          placeholder="What did the Buddha say about anger?"
          describedBy={HELP}
          textareaRef={box}
        />
        <p id={HELP} className="text-xs text-pretty text-muted-foreground">
          Enter searches, Shift+Enter starts a new line. Passages are in English; ask in any language.
        </p>
      </div>

      {found ? (
        <Results found={found} onAgain={() => void search(found.question)} />
      ) : (
        <ul aria-label="Things to look for" className="flex flex-wrap gap-2">
          {suggestions.map((suggestion) => (
            <li key={suggestion.label}>
              <Button variant="outline" size="sm" disabled={unavailable} onClick={() => offer(suggestion.question)}>
                {suggestion.label}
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
  const running = found.phase === "searching"
  return (
    <section aria-label="Passages found" aria-busy={running} className="flex flex-col gap-4">
      <Run found={found} />

      {found.phase === "failed" ? (
        <>
          <Alert variant="destructive">
            <WarningCircleIcon />
            <AlertTitle>The search did not finish</AlertTitle>
            <AlertDescription>{found.message}</AlertDescription>
          </Alert>
          <div>
            <Button variant="outline" size="sm" onClick={onAgain}>
              <ArrowCounterClockwiseIcon data-icon="inline-start" />
              Try again
            </Button>
          </div>
        </>
      ) : found.phase === "done" && found.passages.length === 0 ? (
        <p role="status" className="text-sm text-pretty text-muted-foreground">
          {found.note ?? "Nothing in the WeBuddhist library speaks to that. Try other words."}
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
  const running = found.phase === "searching"
  const steps: TraceStep[] = [
    { icon: <ChatTextIcon />, title: "Read your question" },
    ...found.searches.flatMap((search) => searchLines(search, running)),
  ]
  if (running && found.searches.every(isOver)) {
    steps.push({
      icon: <BooksIcon />,
      status: "running",
      title: found.searches.length === 0 ? "Choosing what to search for" : "Choosing the passages that answer",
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
            title: "Searched the WeBuddhist library",
            description: found.phase === "done" ? count(found.passages.length, "passage") : null,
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
