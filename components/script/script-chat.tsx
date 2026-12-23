"use client"

import { useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import {
  ArrowCounterClockwiseIcon,
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  BookOpenTextIcon,
  BooksIcon,
  ChatTextIcon,
  CopyIcon,
  MagnifyingGlassIcon,
  MapTrifoldIcon,
  PenNibIcon,
  WarningCircleIcon,
  WifiSlashIcon,
  XIcon,
} from "@/components/icons"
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
import { searchLines, Step, type TraceStep } from "@/components/library/search-trace"
import { BriefCard } from "@/components/script/brief-card"
import { useDurationText } from "@/components/script/duration"
import { PromptInput } from "@/components/script/prompt-input"
import { ReviseForm } from "@/components/script/revise-form"
import { ScriptText, sourceAnchor } from "@/components/script/script-text"
import { SkillPicker } from "@/components/script/skill-picker"
import { useSkillWords } from "@/components/script/skill-words"
import { isOver, isRunning, openTurn, useGenerate, type Turn } from "@/components/script/use-generate"
import { useSavedScript } from "@/components/script/use-script"
import type { ScriptView } from "@/lib/scripts"
import {
  citedKeys,
  countWords,
  DEFAULT_DURATION,
  isDuration,
  MAX_PROMPT_LENGTH,
  plainText,
  spokenSeconds,
  wordsFor,
  type Brief,
  type GenerateInput,
  type ScriptSource,
} from "@/lib/script/rules"
import { skillFor, STORY, type Skill } from "@/lib/script/skills"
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
  /** A passage of the WeBuddhist library to build the next story on, brought from the Library tool. */
  passage?: ScriptSource | null
  /** A passage was named in the address, and the library would not give it. */
  passageMissing?: boolean
}

const HELP = "script-prompt-help"

/* The thread is as wide as the studio's header (app/[locale]/studio/script/page.tsx).
   A script in it is not: a line that long is lost by the eye on its way
   back, so the words keep to a width that reads. */
const MEASURE = "max-w-3xl"

type Words = ReturnType<typeof useTranslations<"script.scriptChat">>
type ActionWords = ReturnType<typeof useTranslations<"common.actions">>

/* The Write page: a conversation in which each message asks for a story.

   Before anything is asked it is a question, the box to answer it in and a
   few ideas to start from. After that it is a thread, the box at its
   foot. A story goes in stages, each a turn of the thread:

   1. The idea, on the creator's side; against it one line for what the
      story agent does (the step it is at, then what its searches of the
      WeBuddhist library came to, each step behind a caret) and then the
      plan of the story, as a card the creator can edit: the meaning, the
      character, the beats of its skill. "Try another story" asks for a different
      plan of the same idea, as a sibling card.
   2. "Write the script" sends the plan as edited; against it the script,
      arriving as it is written. A finished script stays in the thread,
      with the way to its own page, where it is edited, shared and checked
      against its sources.
   3. "Revise" under a finished script opens a box for what should change;
      the script is written again with those notes as a new script, and
      the earlier one stays.

   Any other message in the box is a new story. To change a finished
   script by hand, its own page has the editor.

   The thread is the page's memory only: the stories themselves are saved
   as they go and are in My scripts whatever happens to this tab. A story
   planned earlier and left there is taken up again through `resume`. */
export function ScriptChat({
  modelReady,
  libraryReady,
  initialPrompt = "",
  initialDuration,
  resume = null,
  passage = null,
  passageMissing = false,
}: Props) {
  const t = useTranslations("script.scriptChat")
  const words = useSkillWords()
  const [prompt, setPrompt] = useState(initialPrompt)
  const [chosen, setChosen] = useState(passage)
  // The format stays for every story asked here until another is chosen, so a creator can make a series.
  const [format, setFormat] = useState<Skill | null>(null)
  const shape = format ?? STORY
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
  const send = () => {
    const from = chosen && { textId: chosen.textId, editionId: chosen.editionId, segmentIds: chosen.segmentIds }
    ask(
      {
        stage: "brief",
        prompt: prompt.trim().slice(0, MAX_PROMPT_LENGTH),
        durationSeconds: duration,
        ...(from ? { passage: from } : {}),
        ...(format ? { skill: format.id } : {}),
      },
      duration,
    )
    setPrompt("")
    // The passage goes with the one story it was brought for.
    setChosen(null)
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-4", empty && "justify-center")}>
      {empty ? (
        <div className="flex flex-col gap-2 text-center">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">{words.question(shape)}</h1>
          <p className="mx-auto max-w-prose text-sm text-pretty text-muted-foreground">{format ? words.detail(format) : t("intro")}</p>
        </div>
      ) : (
        <>
          <h1 className="sr-only">{t("title")}</h1>
          <ScriptThread
            turns={turns}
            busy={busy}
            closed={written}
            onAgain={(turn) => offer(turn.prompt, turn.durationSeconds)}
            onAnother={(turn) =>
              ask(
                {
                  stage: "brief",
                  prompt: turn.prompt,
                  durationSeconds: turn.durationSeconds,
                  ...(turn.skill ? { skill: turn.skill } : {}),
                },
                turn.durationSeconds,
              )
            }
            onWrite={(turn, brief) => turn.id && ask({ stage: "script", id: turn.id, brief }, turn.durationSeconds)}
            onRevise={(turn, notes) => turn.id && ask({ stage: "revise", id: turn.id, notes }, turn.durationSeconds)}
          />
        </>
      )}

      <div className="flex shrink-0 flex-col gap-2">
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
        {passageMissing ? (
          <Alert>
            <BooksIcon />
            <AlertTitle>{t("passageMissing.title")}</AlertTitle>
            <AlertDescription>{t("passageMissing.body")}</AlertDescription>
          </Alert>
        ) : null}
        {chosen ? <ChosenPassage passage={chosen} onRemove={() => setChosen(null)} /> : null}
        <PromptInput
          prompt={prompt}
          onPrompt={setPrompt}
          duration={duration}
          onDuration={setDuration}
          start={
            <SkillPicker
              skill={shape}
              disabled={unavailable}
              onSkill={(next) => {
                setFormat(next.id === STORY.id ? null : next)
                setDuration(next.durationSeconds)
              }}
            />
          }
          onSend={send}
          busy={busy}
          unavailable={unavailable}
          placeholder={empty ? words.placeholder(shape) : words.another(shape)}
          describedBy={HELP}
          textareaRef={box}
        />
        <p id={HELP} className="text-xs text-pretty text-muted-foreground">
          {empty ? t("helpEmpty") : t("helpThread")}
        </p>
      </div>

      {empty ? (
        <ul aria-label={t("ideas")} className="flex flex-wrap justify-center gap-2">
          {shape.ideas.map((suggestion, index) => {
            const idea = words.idea(shape, index)
            return (
              <li key={suggestion.label}>
                <Button variant="outline" size="sm" disabled={unavailable} onClick={() => offer(idea.prompt)}>
                  {idea.label}
                </Button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

/* The passage the next story is to be built on, brought from the Library
   tool: where it is from and its first lines, and a way to write without it. */
function ChosenPassage({ passage, onRemove }: { passage: ScriptSource; onRemove: () => void }) {
  const t = useTranslations("script.scriptChat")
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm">
      <BookOpenTextIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-pretty">
          {t.rich("writingFrom", {
            name: passage.reference ? t("titleAndReference", { title: passage.title, reference: passage.reference }) : passage.title,
            muted: (chunks) => <span className="text-muted-foreground">{chunks}</span>,
            strong: (chunks) => <span className="font-medium">{chunks}</span>,
          })}
        </p>
        <p className="line-clamp-2 text-xs whitespace-pre-line text-muted-foreground">{passage.text}</p>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label={t("withoutPassage")} onClick={onRemove}>
        <XIcon />
      </Button>
    </div>
  )
}

/** A story planned earlier, as the turn that planned it. */
function resumed(script: ScriptView): Turn {
  const skill = script.brief?.skill
  return {
    ...openTurn(
      "turn-0",
      { stage: "brief", prompt: script.prompt ?? "", durationSeconds: script.durationSeconds, ...(skill ? { skill } : {}) },
      script.durationSeconds,
    ),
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
  const t = useTranslations("script.scriptChat")
  const words = useSkillWords()
  const durationText = useDurationText()
  const said = turn.stage === "script" ? t("askedScript") : turn.prompt
  const length = { duration: durationText(turn.durationSeconds), words: wordsFor(turn.durationSeconds) }
  return (
    <Message align="end">
      <MessageContent>
        <Bubble align="end" variant="muted">
          <BubbleContent className="whitespace-pre-line">{said}</BubbleContent>
        </Bubble>
        {turn.stage === "brief" ? (
          <MessageFooter className="tabular-nums">
            {turn.skill ? t("askedLengthSkill", { skill: words.name(skillFor(turn.skill) ?? STORY), ...length }) : t("askedLength", length)}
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
   say: the searches, then the plan or the words. Once the
   run has ended, or gone out of hearing, it is the story as it was saved,
   which is the one to trust: a script's title is written after its text,
   and a mark that names no passage the library gave has been taken out. */
function Answer({ turn, busy, closed, onAgain, onAnother, onWrite, onRevise }: AnswerProps) {
  const t = useTranslations("script.scriptChat")
  const actions = useTranslations("common.actions")
  const { script, unread } = useSavedScript(turn.id, turn.phase === "done" || turn.phase === "lost")
  const [revising, setRevising] = useState(false)
  const failure = turn.phase === "failed" ? turn.message : script?.status === "failed" ? script.errorMessage : null
  const written = script?.status === "ready" ? script : null
  const planned = turn.stage === "brief" ? (turn.brief ?? script?.brief ?? null) : null
  // Out of hearing and not yet saved: there is nothing sure to show but that it goes on.
  const away = turn.phase === "lost" && !written && !planned && failure === null
  // Turned away before anything was done: no credits left, a run already going, no connection.
  const refused = turn.phase === "failed" && turn.searches.length === 0 && turn.text === ""

  return (
    <Message>
      <MessageContent className="gap-4">
        {refused ? null : <Run turn={turn} planned={planned !== null} />}

        {/* A note, not a line of the run: it has more to say than a line holds. */}
        {away ? (
          <Marker role="status">
            <MarkerIcon>
              <WifiSlashIcon />
            </MarkerIcon>
            <MarkerContent>{unread ? t("away.unread") : t("away.waiting")}</MarkerContent>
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
        ) : written ? (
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
            <AlertTitle>{turn.stage === "brief" ? t("failed.plan") : t("failed.script")}</AlertTitle>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}

        {failure !== null ? (
          turn.stage === "brief" ? (
            <MessageFooter className="px-0">
              <Button variant="outline" size="sm" onClick={onAgain}>
                <ArrowCounterClockwiseIcon data-icon="inline-start" />
                {t("again")}
              </Button>
            </MessageFooter>
          ) : null
        ) : turn.id && turn.stage !== "brief" && (written || turn.phase === "done" || unread) ? (
          <MessageFooter className="flex-wrap gap-2">
            <Button variant="outline" size="sm" render={<Link href={`/studio/script/${turn.id}`} />} nativeButton={false}>
              {t("open")}
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
            {written ? (
              <>
                <Button variant="ghost" size="sm" aria-expanded={revising} onClick={() => setRevising(!revising)}>
                  <ArrowsClockwiseIcon data-icon="inline-start" />
                  {t("revise")}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => copy(written, t, actions)}>
                  <CopyIcon data-icon="inline-start" />
                  {t("copyText")}
                </Button>
              </>
            ) : null}
          </MessageFooter>
        ) : null}

        {revising && written && turn.stage !== "brief" ? (
          <ReviseForm
            busy={busy}
            onRevise={(notes) => {
              setRevising(false)
              onRevise(notes)
            }}
            onCancel={() => setRevising(false)}
            className={MEASURE}
          />
        ) : null}
      </MessageContent>
    </Message>
  )
}

/* What the agents did, as one line with the steps behind it: while the
   run goes the line is the step it is at, and once it is over the line
   is what the run came to. The caret opens the steps, each with its own
   detail behind it. The steps are in the page whether or not they are
   shown, so that opening them is instant and what they say is there for
   whoever reads the page without eyes. */
function Run({ turn, planned }: { turn: Turn; planned: boolean }) {
  const t = useTranslations("script.scriptChat")
  const running = isRunning(turn)
  const lines: TraceStep[] = [
    {
      icon: <ChatTextIcon />,
      status: turn.phase === "starting" ? "running" : undefined,
      title: turn.phase === "starting" ? t("run.reading") : t("run.read"),
    },
    ...turn.searches.flatMap((search) => searchLines(search, running)),
  ]
  if (turn.phase === "searching" && turn.searches.every(isOver)) {
    lines.push({
      icon: turn.stage === "brief" ? <MapTrifoldIcon /> : <PenNibIcon />,
      status: "running",
      title: turn.stage === "brief" ? t("run.planning") : t("run.writing"),
    })
  }
  if (turn.stage === "brief" && (planned || turn.phase === "done")) {
    lines.push({ icon: <MapTrifoldIcon />, title: t("run.planned") })
  }
  const summary = summarize(turn, lines, t)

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
function summarize(turn: Turn, lines: TraceStep[], t: Words): TraceStep {
  const last = lines[lines.length - 1]
  if (last.status === "running") return { ...last, detail: undefined }
  const halted = lines.find((line) => line.status === "error")
  if (halted) return { ...halted, detail: undefined }
  if (turn.searches.length > 0) {
    const passages = turn.searches.reduce((sum, search) => sum + (search.found?.read.length ?? 0), 0)
    return {
      icon: <MagnifyingGlassIcon />,
      title: t("run.searched"),
      description: passages > 0 ? t("run.passages", { count: passages }) : t("run.nothing"),
    }
  }
  return { ...last, detail: undefined }
}

/** A script that is written and saved: its title, its text, the passages it cites, and how long it runs. */
function Written({ script }: { script: ScriptView }) {
  const t = useTranslations("script.scriptChat")
  const durationText = useDurationText()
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
            <TraceTitle>{t("written.citesNone")}</TraceTitle>
          </TraceLine>
        ) : (
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine>
                <TraceIcon>
                  <BooksIcon />
                </TraceIcon>
                <TraceTitle>{t("written.cites", { count: cited.length })}</TraceTitle>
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
                        {index + 1}.{" "}
                        {source.reference ? t("titleAndReference", { title: source.title, reference: source.reference }) : source.title}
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
            <TraceTitle>{t("written.length", { words, duration: durationText(spokenSeconds(words)) })}</TraceTitle>
          </TraceLine>
        ) : null}
      </Trace>
    </>
  )
}

async function copy(script: ScriptView, t: Words, actions: ActionWords) {
  try {
    await navigator.clipboard.writeText(`${script.title}\n\n${plainText(script.body)}`)
    toast.add({ type: "success", title: actions("copied"), description: t("copied") })
  } catch {
    toast.add({ type: "error", title: t("copyFailed.title"), description: t("copyFailed.body") })
  }
}
