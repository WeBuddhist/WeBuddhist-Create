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
  FunnelIcon,
  MagnifyingGlassIcon,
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
import { KeysDialog } from "@/components/script/keys-dialog"
import { chosenName, ModelMenu } from "@/components/script/model-menu"
import { PromptInput } from "@/components/script/prompt-input"
import { ScriptText, sourceAnchor } from "@/components/script/script-text"
import { isOver, isRunning, useGenerate, type Search, type Turn } from "@/components/script/use-generate"
import { useSavedScript } from "@/components/script/use-script"
import { chooseModelAction } from "@/app/studio/script/actions"
import type { Cost } from "@/lib/library/search"
import type { ScriptView } from "@/lib/scripts"
import { defaultModel, ownChoice, providerOf, type ModelChoice, type ModelOption } from "@/lib/script/providers"
import {
  citedKeys,
  countWords,
  DEFAULT_DURATION,
  durationLabel,
  isDuration,
  MAX_PROMPT_LENGTH,
  plainText,
  spokenSeconds,
  wordsFor,
} from "@/lib/script/rules"
import { cn } from "@/lib/utils"

type Props = {
  /** False where the deployment has no model of its own to write with. A creator's own key still writes. */
  modelReady: boolean
  /** What the studio's own model is called. */
  studioModel: string
  /** Every service a creator can bring a key for, with the end of their key where they have one. */
  options: ModelOption[]
  /** The model the creator last wrote with. */
  initialChoice: ModelChoice
  /** False where the deployment cannot search the WeBuddhist library: scripts are then written without passages. */
  libraryReady: boolean
  /** A request to begin with: "try again" on a script that failed brings its own. */
  initialPrompt?: string
  initialDuration?: number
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

/* The Write page: a conversation in which each message asks for a script.

   Before anything is asked it is a question, the box to answer it in and a
   few requests to start from. After that it is a thread, the box at its
   foot: the request on the creator's side, and against it what the agent
   does (each search of the WeBuddhist library, stage by stage as it
   happens) and then the script, arriving as it is written. A finished script stays in the thread, with
   the way to its own page, where it is edited, shared and checked against
   its sources.

   Every message is a script of its own. The route does not revise an
   earlier one, and the line under the box says so, since a thread invites
   "make it shorter".

   The thread is the page's memory only: the scripts themselves are saved
   as they are written and are in My scripts whatever happens to this tab.
   For the same reason the page keeps for itself what the model menu and
   the keys change, rather than asking the server for the page again. */
export function ScriptChat({
  modelReady,
  studioModel,
  options: initialOptions,
  initialChoice,
  libraryReady,
  initialPrompt = "",
  initialDuration,
}: Props) {
  const [prompt, setPrompt] = useState(initialPrompt)
  const [duration, setDuration] = useState(initialDuration && isDuration(initialDuration) ? initialDuration : DEFAULT_DURATION)
  const [choice, setChoice] = useState<ModelChoice>(initialChoice)
  const [options, setOptions] = useState(initialOptions)
  const [keysOpen, setKeysOpen] = useState(false)
  const { turns, start } = useGenerate()
  const box = useRef<HTMLTextAreaElement>(null)

  const empty = turns.length === 0
  const busy = turns.some(isRunning)
  const ownKeys = options.some((option) => option.keyHint !== null)
  // The studio's model is missing here and no key of the creator's stands in for it.
  const unavailable = !modelReady && providerOf(choice) === null

  /** Makes `next` the model, here and for the next visit. The server's memory of it is a convenience, so a miss is only mentioned. */
  const choose = (next: ModelChoice) => {
    setChoice(next)
    void chooseModelAction(next).then((result) => {
      if (!result.ok) toast.add({ type: "error", title: "The choice was not remembered", description: result.message })
    })
  }

  /** Puts a request in the box, for the creator to change or send. */
  const offer = (request: string, seconds?: number) => {
    setPrompt(request)
    if (seconds && isDuration(seconds)) setDuration(seconds)
    box.current?.focus()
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
          <ScriptThread turns={turns} onAgain={(turn) => offer(turn.prompt, turn.durationSeconds)} />
        </>
      )}

      <div className="flex shrink-0 flex-col gap-2">
        {!modelReady && !ownKeys ? (
          <Alert>
            <WarningCircleIcon />
            <AlertTitle>Scripts cannot be written here yet</AlertTitle>
            <AlertDescription>
              This deployment has no AI model set up. Nothing is wrong with your account. A key of your own, from the model menu under the
              box, still writes.
            </AlertDescription>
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
          onSend={() => {
            void start({
              prompt: prompt.trim().slice(0, MAX_PROMPT_LENGTH),
              durationSeconds: duration,
              model: choice,
              modelName: chosenName(choice, studioModel),
            })
            setPrompt("")
          }}
          busy={busy}
          unavailable={unavailable}
          placeholder={empty ? "A story about patience, for a child whose friend was unkind to them" : "Ask for another story"}
          describedBy={HELP}
          textareaRef={box}
          modelMenu={
            <ModelMenu
              choice={choice}
              onChoice={choose}
              studioModel={studioModel}
              studioReady={modelReady}
              options={options}
              onKeys={() => setKeysOpen(true)}
            />
          }
        />
        <KeysDialog
          open={keysOpen}
          onOpenChange={setKeysOpen}
          options={options}
          onSaved={(provider, hint) => {
            // A key just checked writes from here on, with its service's first model, as the server also remembers it (saveModelKey).
            setOptions((before) => before.map((option) => (option.provider === provider ? { ...option, keyHint: hint } : option)))
            setChoice(ownChoice(provider, defaultModel(provider).id))
          }}
          onRemoved={(provider) => {
            setOptions((before) => before.map((option) => (option.provider === provider ? { ...option, keyHint: null } : option)))
            if (providerOf(choice) === provider) setChoice("studio")
          }}
        />
        <p id={HELP} className="text-xs text-pretty text-muted-foreground">
          {empty
            ? "Enter sends, Shift+Enter starts a new line. Write in the language you want the story in."
            : "Each message asks for a new story. To change one that is written, open it and edit it there."}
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

/* The thread: for each turn the request, then what came of it. The request
   is what the view holds to when a turn begins, and the answer is followed
   as it grows, until the reader scrolls away from it. */
export function ScriptThread({ turns, onAgain }: { turns: Turn[]; onAgain: (turn: Turn) => void }) {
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
                <Answer turn={turn} onAgain={() => onAgain(turn)} />
              </MessageScrollerItem>,
            ])}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  )
}

/** The creator's side of a turn: what was asked for, at what length, and of which model. */
function Asked({ turn }: { turn: Turn }) {
  return (
    <Message align="end">
      <MessageContent>
        <Bubble align="end" variant="muted">
          <BubbleContent className="whitespace-pre-line">{turn.prompt}</BubbleContent>
        </Bubble>
        <MessageFooter className="tabular-nums">
          {durationLabel(turn.durationSeconds)} · about {wordsFor(turn.durationSeconds).toLocaleString("en")} words · {turn.modelName}
        </MessageFooter>
      </MessageContent>
    </Message>
  )
}

/* The agent's side of a turn. While the run is heard it is what the lines
   say: the searches, then the words. Once the run has ended, or gone out
   of hearing, it is the script as it was saved, which is the one to trust:
   its title is written after its text, and a mark that names no passage
   the library gave has been taken out. */
function Answer({ turn, onAgain }: { turn: Turn; onAgain: () => void }) {
  const { script, unread } = useSavedScript(turn.id, turn.phase === "done" || turn.phase === "lost")
  const failure = turn.phase === "failed" ? turn.message : script?.status === "failed" ? script.errorMessage : null
  const written = script?.status === "ready" ? script : null
  // Out of hearing and not yet saved: there is nothing sure to show but that it goes on.
  const away = turn.phase === "lost" && !written && failure === null
  // Turned away before a run began: over the day's limit, a run already going, no connection.
  const refused = turn.phase === "failed" && turn.id === null

  return (
    <Message>
      <MessageContent className="gap-4">
        {refused ? null : (
          <Trace>
            <TraceLine status={turn.phase === "starting" ? "running" : undefined}>
              <TraceIcon>
                <ChatTextIcon />
              </TraceIcon>
              <TraceTitle>{turn.phase === "starting" ? "Reading your request" : "Read your request"}</TraceTitle>
            </TraceLine>
            {turn.searches.map((search, index) => (
              <SearchSteps key={index} search={search} running={isRunning(turn)} />
            ))}
            {turn.phase === "searching" && turn.searches.every(isOver) ? (
              <TraceLine status="running">
                <TraceIcon>
                  <PenNibIcon />
                </TraceIcon>
                <TraceTitle>Writing the script</TraceTitle>
              </TraceLine>
            ) : null}
          </Trace>
        )}

        {/* A note, not a line of the run: it has more to say than a line holds. */}
        {away ? (
          <Marker role="status">
            <MarkerIcon>
              <WifiSlashIcon />
            </MarkerIcon>
            <MarkerContent>
              {unread
                ? "The connection was lost, and this page cannot reach the script. It is still being written: look for it in My scripts."
                : "The connection was lost, but the script is still being written. It will appear here when it is ready, and it will be in My scripts."}
            </MarkerContent>
          </Marker>
        ) : null}

        {written ? (
          <Written script={written} />
        ) : failure === null && !away && turn.text ? (
          <Bubble variant="ghost">
            <BubbleContent>
              <ScriptText body={turn.text} sourcesAt={null} className={MEASURE} />
            </BubbleContent>
          </Bubble>
        ) : null}

        {failure !== null ? (
          <Alert variant="destructive">
            <WarningCircleIcon />
            <AlertTitle>The script was not written</AlertTitle>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}

        {failure !== null ? (
          <MessageFooter className="px-0">
            <Button variant="outline" size="sm" onClick={onAgain}>
              <ArrowCounterClockwiseIcon data-icon="inline-start" />
              Use this request again
            </Button>
          </MessageFooter>
        ) : turn.id && (written || turn.phase === "done" || unread) ? (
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
function SearchSteps({ search, running }: { search: Search; running: boolean }) {
  const { matched, chosen, found } = search
  const going = !isOver(search) && running
  // Left where it was: the run ended under it, or the library stopped answering.
  const halted = search.unanswered || (!isOver(search) && !running)
  const waiting = going ? "running" : halted ? "error" : undefined
  // Every phrase went unanswered: there is nothing to choose from.
  const silent = matched !== null && matched.queries.every((query) => query.failed)
  // No phrase matched anything, so there is nothing to choose from either.
  const nothing = matched !== null && matched.queries.every((query) => query.hits === 0)

  return (
    <>
      <Step
        icon={<MagnifyingGlassIcon />}
        status={matched ? (silent ? "error" : undefined) : waiting}
        title={
          silent
            ? "The WeBuddhist library did not answer"
            : matched || !waiting
              ? "Searched the WeBuddhist library"
              : going
                ? "Searching the WeBuddhist library"
                : search.unanswered
                  ? "Could not reach the WeBuddhist library"
                  : "Stopped searching the WeBuddhist library"
        }
        description={matched || search.queries.length > 0 ? count((matched?.queries ?? search.queries).length, "phrase") : null}
      >
        {matched ? (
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
        )}
      </Step>

      {matched && !silent ? (
        <Step
          icon={<FunnelIcon />}
          status={chosen ? undefined : waiting}
          title={
            chosen
              ? chosen.passages > 0
                ? `Chose ${count(chosen.passages, "passage")} from ${count(chosen.texts, "text")}`
                : "Found no passage to read"
              : going
                ? "Choosing passages"
                : halted
                  ? "Stopped choosing passages"
                  : "Chose passages"
          }
          description={nothing ? "no phrase matched" : null}
        >
          {chosen ? <Requests cost={chosen} /> : null}
        </Step>
      ) : null}

      {found?.read.length || (chosen && chosen.passages > 0) ? (
        <Step
          icon={<BookOpenTextIcon />}
          status={found ? undefined : waiting}
          title={
            found
              ? `Read ${count(found.read.length, "passage")}`
              : going
                ? `Reading ${count(chosen?.passages ?? 0, "passage")}`
                : "Stopped reading the passages"
          }
          description={found ? (found.passages === 0 ? "nothing new" : `${found.passages.toLocaleString("en")} new`) : null}
        >
          {found ? (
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
          ) : null}
        </Step>
      ) : null}
    </>
  )
}

/** A line of the run with more behind it. */
function Step({
  icon,
  title,
  description,
  status,
  children,
}: {
  icon: ReactNode
  title: string
  description?: string | null
  status?: "running" | "error"
  children: ReactNode
}) {
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={status}>
          <TraceIcon>{icon}</TraceIcon>
          <TraceTitle>{title}</TraceTitle>
          {description ? <TraceDescription>{description}</TraceDescription> : null}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="flex flex-col gap-1.5 text-xs">{children}</TraceCollapsibleContent>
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
