"use client"

import { useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import {
  ArrowCounterClockwiseIcon,
  ArrowRightIcon,
  BookOpenTextIcon,
  BooksIcon,
  ChatTextIcon,
  CopyIcon,
  EyeIcon,
  FunnelIcon,
  MagnifyingGlassIcon,
  MapTrifoldIcon,
  PenNibIcon,
  WarningCircleIcon,
  WifiSlashIcon,
} from "@phosphor-icons/react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import { Message, MessageContent, MessageFooter } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { toast } from "@/components/ui/toast"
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
import { BriefCard } from "@/components/script/brief-card"
import { PromptInput } from "@/components/script/prompt-input"
import { ReviewCard } from "@/components/script/review-card"
import { ScriptText, sourceAnchor } from "@/components/script/script-text"
import { isOver, isRunning, openTurn, useGenerate, type Search, type Turn } from "@/components/script/use-generate"
import { useSavedScript } from "@/components/script/use-script"
import type { Cost } from "@/lib/library/search"
import type { ScriptView } from "@/lib/scripts"
import {
  citedKeys,
  countWords,
  DEFAULT_DURATION,
  durationLabel,
  isDuration,
  isReviewCommand,
  MAX_PROMPT_LENGTH,
  plainText,
  REVIEW_COMMAND,
  spokenSeconds,
  wordsFor,
  type Brief,
  type GenerateInput,
} from "@/lib/script/rules"
import { cn } from "@/lib/utils"

type Props = {
  /** False where the deployment has no model to write with. */
  modelReady: boolean
  /** False where the deployment cannot search the WeBuddhist library: scripts are then written without passages. */
  libraryReady: boolean
  /** A request to begin with: "try again" on a script that failed brings its own. */
  initialPrompt?: string
  initialDuration?: number
  /** A story planned earlier and not yet written, to go on with: its brief opens the thread. */
  resume?: ScriptView | null
}

/* Requests to start from: the short one is the button, the long one is what it puts in the box. */
const suggestions = [
  { label: "Patience for children", prompt: "A story about patience, for a child whose friend was unkind to them" },
  { label: "What the Buddha said about anger", prompt: "What the Buddha taught about anger, and one thing to try the next time it rises" },
  { label: "Loving-kindness for beginners", prompt: "An introduction to loving-kindness meditation for someone who has never tried it" },
  { label: "Impermanence and the seasons", prompt: "Impermanence, told as a story through the changing of the seasons" },
]

const HELP = "script-prompt-help"

/* The thread is as wide as the studio's header (app/studio/script/page.tsx).
   A script in it is not: a line that long is lost by the eye on its way
   back, so the words keep to a width that reads. */
const MEASURE = "max-w-3xl"

const count = (number: number, one: string) => `${number.toLocaleString("en")} ${one}${number === 1 ? "" : "s"}`

/* The Write page: a conversation in which each message asks for a story.

   Before anything is asked it is a question, the box to answer it in and a
   few ideas to start from. After that it is a thread, the box at its
   foot. A story goes in stages, each a turn of the thread:

   1. The idea, on the creator's side; against it one line for what the
      story agent does (the step it is at, then what its searches of the
      WeBuddhist library came to, each step behind a caret) and then the
      plan of the story, as a card the creator can edit: the meaning, the
      character, the six beats. "Try another story" asks for a different
      plan of the same idea, as a sibling card.
   2. "Write the script" sends the plan as edited; against it the script,
      arriving as it is written. A finished script stays in the thread,
      with the way to its own page, where it is edited, shared and checked
      against its sources.
   3. "/review" in the box asks for fresh eyes on the latest finished
      script of the thread, and only then: nothing is reviewed unasked.
      Against it, what a reviewer who saw only the script made of it, as a
      card with a box for the creator's own notes.
   4. "Revise the script" under a review sends the review and the
      creator's notes; the script is written again as a new script, and
      the earlier one stays.

   Any other message in the box is a new story. To change a finished
   script by hand, its own page has the editor.

   The thread is the page's memory only: the stories themselves are saved
   as they go and are in My scripts whatever happens to this tab. A story
   planned earlier and left there is taken up again through `resume`. */
export function ScriptChat({ modelReady, libraryReady, initialPrompt = "", initialDuration, resume = null }: Props) {
  const [prompt, setPrompt] = useState(initialPrompt)
  const [duration, setDuration] = useState(initialDuration && isDuration(initialDuration) ? initialDuration : DEFAULT_DURATION)
  const { turns, start } = useGenerate(
    resume?.brief && (resume.status === "briefed" || resume.status === "failed") ? [resumed(resume)] : [],
  )
  const box = useRef<HTMLTextAreaElement>(null)

  const empty = turns.length === 0
  const busy = turns.some(isRunning)
  const unavailable = !modelReady
  // A plan the script has been asked from is what it was: the card closes. It opens again if the writing failed, to be asked again.
  const written = new Set(turns.filter((turn) => turn.stage === "script" && turn.phase !== "failed").map((turn) => turn.id))

  /** Puts a request in the box, for the creator to change or send. */
  const offer = (request: string, seconds?: number) => {
    setPrompt(request)
    if (seconds && isDuration(seconds)) setDuration(seconds)
    box.current?.focus()
  }
  const ask = (input: GenerateInput, seconds: number) => void start(input, seconds)
  // The latest script of the thread that is written, or was being written when the page lost touch: the one "/review" reads.
  const latest = [...turns].reverse().find((turn) => turn.stage !== "brief" && turn.id && (turn.phase === "done" || turn.phase === "lost"))
  const send = () => {
    if (isReviewCommand(prompt)) {
      if (!latest?.id) {
        toast.add({ type: "error", title: "Nothing to review yet", description: `Write a script first, then send ${REVIEW_COMMAND}.` })
        return
      }
      ask({ stage: "review", id: latest.id }, latest.durationSeconds)
    } else {
      ask({ stage: "brief", prompt: prompt.trim().slice(0, MAX_PROMPT_LENGTH), durationSeconds: duration }, duration)
    }
    setPrompt("")
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-4", empty && "justify-center")}>
      {empty ? (
        <div className="flex flex-col gap-2 text-center">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">What story would you like to tell?</h1>
          <p className="mx-auto max-w-prose text-sm text-pretty text-muted-foreground">
            Say what it is about, and anything else that matters: who it is for, the tradition, the tone, the characters. The story is
            written as a script, scene by scene, at the length you choose, and where it draws on a text in the WeBuddhist library the
            passage is kept beside it.
          </p>
        </div>
      ) : (
        <>
          <h1 className="sr-only">New script</h1>
          <ScriptThread
            turns={turns}
            busy={busy}
            closed={written}
            onAgain={(turn) => offer(turn.prompt, turn.durationSeconds)}
            onAnother={(turn) => ask({ stage: "brief", prompt: turn.prompt, durationSeconds: turn.durationSeconds }, turn.durationSeconds)}
            onWrite={(turn, brief) => turn.id && ask({ stage: "script", id: turn.id, brief }, turn.durationSeconds)}
            onRevise={(turn, notes) => turn.id && ask({ stage: "revise", id: turn.id, notes }, turn.durationSeconds)}
          />
        </>
      )}

      <div className="flex shrink-0 flex-col gap-2">
        {!modelReady ? (
          <Alert>
            <WarningCircleIcon />
            <AlertTitle>Scripts cannot be written here yet</AlertTitle>
            <AlertDescription>This deployment has no AI model set up. Nothing is wrong with your account.</AlertDescription>
          </Alert>
        ) : !libraryReady ? (
          <Alert>
            <BooksIcon />
            <AlertTitle>The WeBuddhist library is not connected here</AlertTitle>
            <AlertDescription>Scripts are written without passages from the texts until it is.</AlertDescription>
          </Alert>
        ) : null}
        <PromptInput
          prompt={prompt}
          onPrompt={setPrompt}
          duration={duration}
          onDuration={setDuration}
          onSend={send}
          busy={busy}
          unavailable={unavailable}
          placeholder={empty ? "A story about patience, for a child whose friend was unkind to them" : "Ask for another story"}
          describedBy={HELP}
          textareaRef={box}
        />
        <p id={HELP} className="text-xs text-pretty text-muted-foreground">
          {empty
            ? "Enter sends, Shift+Enter starts a new line. Write in the language you want the story in."
            : prompt.trimStart().startsWith("/")
              ? `${REVIEW_COMMAND} has the latest script read with fresh eyes: what a listener would understand, and notes to revise it by.`
              : `Each message plans a new story. Send ${REVIEW_COMMAND} to have the latest script read with fresh eyes, or open a script to edit it.`}
        </p>
      </div>

      {empty ? (
        <ul aria-label="Stories to start from" className="flex flex-wrap justify-center gap-2">
          {suggestions.map((suggestion) => (
            <li key={suggestion.label}>
              <Button variant="outline" size="sm" disabled={unavailable} onClick={() => offer(suggestion.prompt)}>
                {suggestion.label}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/** A story planned earlier, as the turn that planned it. */
function resumed(script: ScriptView): Turn {
  return {
    ...openTurn("turn-0", { stage: "brief", prompt: script.prompt ?? "", durationSeconds: script.durationSeconds }, script.durationSeconds),
    phase: "done",
    id: script.id,
    brief: script.brief,
  }
}

type ThreadProps = {
  turns: Turn[]
  busy: boolean
  /** The ids of the plans a script has been asked from. */
  closed: Set<string | null>
  onAgain: (turn: Turn) => void
  onAnother: (turn: Turn) => void
  onWrite: (turn: Turn, brief: Brief) => void
  onRevise: (turn: Turn, notes: string) => void
}

/* The thread: for each turn the request, then what came of it. The request
   is what the view holds to when a turn begins, and the answer is followed
   as it grows, until the reader scrolls away from it. */
export function ScriptThread({ turns, busy, closed, onAgain, onAnother, onWrite, onRevise }: ThreadProps) {
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="flex-1">
        <MessageScrollerViewport>
          {/* Not read out while it grows: a screen reader would start the script over with every word. */}
          <MessageScrollerContent aria-busy={turns.some(isRunning)} className="py-4">
            {turns.flatMap((turn) => [
              <MessageScrollerItem key={`${turn.key}-asked`} messageId={`${turn.key}-asked`} scrollAnchor>
                <Asked turn={turn} />
              </MessageScrollerItem>,
              <MessageScrollerItem key={`${turn.key}-answer`} messageId={`${turn.key}-answer`}>
                <Answer
                  turn={turn}
                  busy={busy}
                  closed={closed.has(turn.id)}
                  onAgain={() => onAgain(turn)}
                  onAnother={() => onAnother(turn)}
                  onWrite={(brief) => onWrite(turn, brief)}
                  onRevise={(notes) => onRevise(turn, notes)}
                />
              </MessageScrollerItem>,
            ])}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  )
}

/** The creator's side of a turn: the idea, or what they pressed, and at what length. */
function Asked({ turn }: { turn: Turn }) {
  const said =
    turn.stage === "brief"
      ? turn.prompt
      : turn.stage === "script"
        ? "Write the script from this plan."
        : turn.stage === "review"
          ? REVIEW_COMMAND
          : turn.prompt || "Revise the script with the reviewer's notes."
  return (
    <Message align="end">
      <MessageContent>
        <Bubble align="end" variant="muted">
          <BubbleContent className="whitespace-pre-line">{said}</BubbleContent>
        </Bubble>
        {turn.stage === "brief" ? (
          <MessageFooter className="tabular-nums">
            {durationLabel(turn.durationSeconds)} · about {wordsFor(turn.durationSeconds).toLocaleString("en")} words
          </MessageFooter>
        ) : null}
      </MessageContent>
    </Message>
  )
}

type AnswerProps = {
  turn: Turn
  busy: boolean
  /** For a plan: the script has been asked from it. */
  closed: boolean
  onAgain: () => void
  onAnother: () => void
  onWrite: (brief: Brief) => void
  onRevise: (notes: string) => void
}

/* The agents' side of a turn. While the run is heard it is what the lines
   say: the searches, then the plan or the words, or the review. Once the
   run has ended, or gone out of hearing, it is the story as it was saved,
   which is the one to trust: a script's title is written after its text,
   and a mark that names no passage the library gave has been taken out.
   A review is shown under the turn that asked for it, and nowhere else:
   the plan's turn and the script's turn read the same saved script, and
   its review is not theirs to repeat. */
function Answer({ turn, busy, closed, onAgain, onAnother, onWrite, onRevise }: AnswerProps) {
  const { script, unread } = useSavedScript(turn.id, turn.phase === "done" || turn.phase === "lost")
  const reviewing = turn.stage === "review"
  // A review that fails leaves the script as it was: its row's failure, if any, is an older story.
  const failure = turn.phase === "failed" ? turn.message : !reviewing && script?.status === "failed" ? script.errorMessage : null
  const written = script?.status === "ready" ? script : null
  const planned = turn.stage === "brief" ? (turn.brief ?? script?.brief ?? null) : null
  const review = reviewing ? (turn.review ?? written?.review ?? null) : null
  // Out of hearing and not yet saved: there is nothing sure to show but that it goes on.
  const away = turn.phase === "lost" && !written && !planned && failure === null
  // Turned away before anything was done: over the day's limit, a run already going, no connection, nothing finished to review.
  // A review that failed while it was read is the same: its one line has nothing to add to the reason.
  const refused = turn.phase === "failed" && turn.searches.length === 0 && turn.text === ""

  return (
    <Message>
      <MessageContent className="gap-4">
        {refused ? null : <Run turn={turn} planned={planned !== null} review={review !== null} />}

        {/* A note, not a line of the run: it has more to say than a line holds. */}
        {away || (reviewing && turn.phase === "lost" && !review) ? (
          <Marker role="status">
            <MarkerIcon>
              <WifiSlashIcon />
            </MarkerIcon>
            <MarkerContent>
              {reviewing
                ? "The connection was lost while the script was being read. The review is kept with the script when it is done: open the script to see it."
                : unread
                  ? "The connection was lost, and this page cannot reach the script. It is still being written: look for it in My scripts."
                  : "The connection was lost, but the script is still being written. It will appear here when it is ready, and it will be in My scripts."}
            </MarkerContent>
          </Marker>
        ) : null}

        {planned ? (
          <Bubble variant="ghost">
            <BubbleContent>
              <BriefCard
                key={turn.id ?? turn.key}
                brief={planned}
                editable={!closed && failure === null}
                busy={busy}
                onWrite={onWrite}
                onAnother={onAnother}
                className={MEASURE}
              />
            </BubbleContent>
          </Bubble>
        ) : reviewing ? null : written ? (
          <Written script={written} />
        ) : failure === null && !away && turn.text ? (
          <Bubble variant="ghost">
            <BubbleContent>
              <ScriptText body={turn.text} sourcesAt={null} className={MEASURE} />
            </BubbleContent>
          </Bubble>
        ) : null}

        {review ? (
          <Bubble variant="ghost">
            <BubbleContent>
              <ReviewCard review={review} onRevise={onRevise} busy={busy} className={MEASURE} />
            </BubbleContent>
          </Bubble>
        ) : null}

        {failure !== null ? (
          <Alert variant="destructive">
            <WarningCircleIcon />
            <AlertTitle>
              {turn.stage === "brief"
                ? "The story was not planned"
                : reviewing
                  ? "The script was not reviewed"
                  : "The script was not written"}
            </AlertTitle>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}

        {failure !== null ? (
          turn.stage === "brief" ? (
            <MessageFooter className="px-0">
              <Button variant="outline" size="sm" onClick={onAgain}>
                <ArrowCounterClockwiseIcon data-icon="inline-start" />
                Use this request again
              </Button>
            </MessageFooter>
          ) : null
        ) : turn.id && turn.stage !== "brief" && !reviewing && (written || turn.phase === "done" || unread) ? (
          <MessageFooter className="flex-wrap gap-2">
            <Button variant="outline" size="sm" render={<Link href={`/studio/script/${turn.id}`} />} nativeButton={false}>
              Open the script
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
            {written ? (
              <Button variant="ghost" size="sm" onClick={() => copy(written)}>
                <CopyIcon data-icon="inline-start" />
                Copy text
              </Button>
            ) : null}
          </MessageFooter>
        ) : null}
      </MessageContent>
    </Message>
  )
}

/** A line of the run: what a stage came to, and behind it, when there is more, what it was. */
type Line = {
  icon: ReactNode
  title: string
  description?: string | null
  status?: "running" | "error"
  detail?: ReactNode
}

/* What the agents did, as one line with the steps behind it: while the
   run goes the line is the step it is at, and once it is over the line
   is what the run came to. The caret opens the steps, each with its own
   detail behind it. The steps are in the page whether or not they are
   shown, so that opening them is instant and what they say is there for
   whoever reads the page without eyes. */
function Run({ turn, planned, review }: { turn: Turn; planned: boolean; review: boolean }) {
  const running = isRunning(turn)
  // A review is one step, with no request to read and nothing to search.
  if (turn.stage === "review") {
    const line: Line = {
      icon: <EyeIcon />,
      status: running ? "running" : undefined,
      title: review ? "Read it with fresh eyes" : running ? "Reading it with fresh eyes" : "Lost touch while it was being read",
    }
    return (
      <Trace>
        <Step {...line} />
      </Trace>
    )
  }
  const lines: Line[] = [
    {
      icon: <ChatTextIcon />,
      status: turn.phase === "starting" ? "running" : undefined,
      title: turn.phase === "starting" ? "Reading your request" : "Read your request",
    },
    ...turn.searches.flatMap((search) => searchLines(search, running)),
  ]
  if (turn.phase === "searching" && turn.searches.every(isOver)) {
    lines.push({
      icon: turn.stage === "brief" ? <MapTrifoldIcon /> : <PenNibIcon />,
      status: "running",
      title: turn.stage === "brief" ? "Planning the story" : "Writing the script",
    })
  }
  if (turn.stage === "brief" && (planned || turn.phase === "done")) {
    lines.push({ icon: <MapTrifoldIcon />, title: "Planned the story" })
  }
  const summary = summarize(turn, lines)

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
          <Trace>
            {lines.map((line, index) => (
              <Step key={index} {...line} />
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}

/** The one line that stands for the run: the step it is at, the step it stopped at, or what its searches came to. */
function summarize(turn: Turn, lines: Line[]): Line {
  const last = lines[lines.length - 1]
  if (last.status === "running") return { ...last, detail: undefined }
  const halted = lines.find((line) => line.status === "error")
  if (halted) return { ...halted, detail: undefined }
  if (turn.searches.length > 0) {
    const passages = turn.searches.reduce((sum, search) => sum + (search.found?.read.length ?? 0), 0)
    return {
      icon: <MagnifyingGlassIcon />,
      title: "Searched the WeBuddhist library",
      description: passages > 0 ? count(passages, "passage") : "nothing to read",
    }
  }
  return { ...last, detail: undefined }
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
function searchLines(search: Search, running: boolean): Line[] {
  const { matched, chosen, found } = search
  const going = !isOver(search) && running
  // Left where it was: the run ended under it, or the library stopped answering.
  const halted = search.unanswered || (!isOver(search) && !running)
  const waiting = going ? "running" : halted ? "error" : undefined
  // Every phrase went unanswered: there is nothing to choose from.
  const silent = matched !== null && matched.queries.every((query) => query.failed)
  // No phrase matched anything, so there is nothing to choose from either.
  const nothing = matched !== null && matched.queries.every((query) => query.hits === 0)

  const lines: Line[] = [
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
function Step({ icon, title, description, status, detail }: Line) {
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

/** A script that is written and saved: its title, its text, the passages it cites, and how long it runs. */
function Written({ script }: { script: ScriptView }) {
  const page = `/studio/script/${script.id}`
  const cited = citedKeys(script.body).flatMap((key) => script.sources.filter((source) => source.key === key))
  const words = countWords(script.body)
  return (
    <>
      <Bubble variant="ghost">
        <BubbleContent className="flex flex-col gap-4">
          <h2 className="font-heading text-xl font-semibold tracking-tight text-balance">{script.title}</h2>
          <ScriptText body={script.body} sourcesAt={page} className={MEASURE} />
        </BubbleContent>
      </Bubble>
      <Trace>
        {cited.length === 0 ? (
          <TraceLine>
            <TraceIcon>
              <BooksIcon />
            </TraceIcon>
            <TraceTitle>Cites no passage from the WeBuddhist library</TraceTitle>
          </TraceLine>
        ) : (
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine>
                <TraceIcon>
                  <BooksIcon />
                </TraceIcon>
                <TraceTitle>Cites {count(cited.length, "passage")} from the WeBuddhist library</TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <Trace>
                {cited.map((source, index) => (
                  <Link key={source.key} href={`${page}#${sourceAnchor(source.key)}`}>
                    <TraceLine>
                      <TraceIcon>
                        <BookOpenTextIcon />
                      </TraceIcon>
                      <TraceTitle>
                        {index + 1}. {source.title}
                        {source.reference ? `, ${source.reference}` : ""}
                      </TraceTitle>
                      <TraceIcon>
                        <ArrowRightIcon />
                      </TraceIcon>
                    </TraceLine>
                  </Link>
                ))}
              </Trace>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        )}
        {words ? (
          <TraceLine>
            <TraceIcon>
              <PenNibIcon />
            </TraceIcon>
            <TraceTitle>
              {words.toLocaleString("en")} words, about {durationLabel(spokenSeconds(words))} to say
            </TraceTitle>
          </TraceLine>
        ) : null}
      </Trace>
    </>
  )
}

async function copy(script: ScriptView) {
  try {
    await navigator.clipboard.writeText(`${script.title}\n\n${plainText(script.body)}`)
    toast.add({ type: "success", title: "Copied", description: "The script is on your clipboard as plain text, without its source marks." })
  } catch {
    toast.add({ type: "error", title: "Could not copy", description: "The browser did not allow it. Select the text and copy it by hand." })
  }
}
