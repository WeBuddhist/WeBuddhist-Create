"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import { useRouter } from "@/i18n/navigation"
import { Progress as ProgressPrimitive } from "@base-ui/react/progress"
import { cn } from "cn"

import { addClipAction, deleteSourceAction, renameSourceAction } from "@/app/[locale]/studio/clipper/actions"
import { AskedFor } from "@/components/clipper/asked-for"
import { ClipCard } from "@/components/clipper/clip-card"
import { EditableTitle } from "@/components/clipper/editable-title"
import { useLengthLabel } from "@/components/clipper/measures"
import { useClipRefusal } from "@/components/clipper/refusals"
import { Transcript, type Marked } from "@/components/clipper/transcript"
import { useBringingOf, useGoingTo, useKeepTabOpen, useLocalUrl } from "@/components/clipper/use-bringing"
import { useKeepTabOpenWhileMaking, useMadeClips } from "@/components/clipper/use-making"
import { usePlayer } from "@/components/clipper/use-player"
import { useSource, useSourceCache, useWords } from "@/components/clipper/use-source"
import { Waiting, type Wait } from "@/components/clipper/waiting"
import {
  ArrowLeftIcon,
  ArrowsClockwiseIcon,
  FilmSlateIcon,
  PlusIcon,
  ScissorsIcon,
  TrashIcon,
  UploadSimpleIcon,
  WarningIcon,
} from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { forget, goingTo, sendVideoAgain, type Bringing } from "@/lib/clipper/bring"
import { clipCues, cueAt, cuesOf, type Cue } from "@/lib/clipper/captions"
import { putAwayOf } from "@/lib/clipper/making"
import { creditsChanged } from "@/lib/credits/changed"
import {
  clock,
  cropWindow,
  sentences,
  SOURCE_MIMES,
  type Framing,
  type Longest,
  type Sentence,
  type ShownCue,
  type SourceView,
} from "@/lib/clipper/rules"

/* A video's own page in the Clipper. While the talk is written down and
   its first clips are chosen, one sheet stands where the desk will be and
   says which of the three steps is under way (components/clipper/
   waiting.tsx); the desk then takes its place in one step, with the video
   and what was said on one side and the clips on the other. Nothing else
   comes and goes on the way, so the page never moves under its reader:
   how far the video's own upload is, is a line under the title. The clips are a list to play and scan, and one of
   them at a time is open to be worked on: moved by a sentence at either
   end, shaped for the screen it will be watched on, given captions, and
   made into a video, here in the browser, to download or to post. The
   creator can also mark a clip of their own in what was said, or ask for
   the proposals again. */

const failed = (message: string) => toast.add({ type: "error", title: message })

/** Asks the studio to begin a step. Answers why it will not, or null when it has begun. */
function useAsk() {
  const t = useTranslations("clipper.sourceDesk.problems")
  return async (path: string, body: unknown = {}): Promise<string | null> => {
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      if (response.ok) return null
      const answer = (await response.json().catch(() => ({}))) as { message?: string }
      return answer.message ?? t("refused")
    } catch {
      return t("unreachable")
    }
  }
}

export function SourceDesk({ initial }: { initial: SourceView }) {
  const { source, gone } = useSource(initial)
  const cache = useSourceCache(source.id)
  const player = usePlayer()
  useKeepTabOpen()
  useKeepTabOpenWhileMaking()
  useMadeClips(source.id, cache.keepClip)

  // What this tab is sending for the video. When its video is up, or its talk handed over, the studio is asked at once how the video now stands.
  const job = useBringingOf(source.id)
  const videoUp = job?.videoDone ?? false
  const handedOver = job?.handedOver ?? false
  const { refresh } = cache
  useEffect(() => {
    if (videoUp || handedOver) void refresh()
  }, [videoUp, handedOver, refresh])
  // Deleted from this page: it is left as it is until the list takes its place.
  const [deleting, setDeleting] = useState(false)
  // The page that was gone to straight from bringing the video is here.
  useEffect(() => goingTo(null), [])

  // What the video is waiting for, until its first clips arrive. Once the desk has been shown it stays: clips asked for again are waited for on the desk, beside what is already there.
  const [settled, setSettled] = useState(false)
  const wait = useWait(settled ? null : waitFor(source, job), job)
  if (!wait && source.heard && !settled) setSettled(true)
  // Whether the desk takes the sheet's place before the creator's eyes, and so comes in gently.
  const [waited] = useState(wait !== null)

  // The clip whose crop is drawn on the video: the last one played or shaped, at the framing being dragged if one is.
  const [framing, setFraming] = useState<{ clipId: string; at: Framing | null } | null>(null)
  const frame = useCallback((clipId: string, at: Framing | null) => setFraming({ clipId, at }), [])
  const framed = framing ? source.clips.find((clip) => clip.id === framing.clipId) : undefined
  const cropAt = framed?.shape === "upright-crop" ? (framing?.at ?? { focus: framed.focus, spread: framed.spread }) : null

  // The clip that is open to be worked on: the first one until the creator opens or closes one, and none once they close it.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined)
  const first = source.clips[0]?.id ?? null
  const open = chosen === null ? null : chosen && source.clips.some((clip) => clip.id === chosen) ? chosen : first
  const openClip = useCallback(
    (clipId: string | null) => {
      setChosen(clipId)
      // Its crop is the one drawn on the video.
      if (clipId) frame(clipId, null)
    },
    [frame],
  )

  // Captions come from what was said: cut into lines once for the whole talk, and shown over the video while a clip that has them plays.
  const { words } = useWords(source)
  const cues = useMemo(() => (words ? cuesOf(words, sentences(words)) : null), [words])
  const playing = player.stretch ? source.clips.find((clip) => clip.id === player.stretch?.clipId) : undefined
  const captions = useMemo(
    () => (cues && playing?.captions ? { startMs: playing.startMs, lines: clipCues(cues, playing, playing.captionEdits) } : null),
    [cues, playing],
  )

  // The video is not the studio's any more: its sound could not be sent from this tab, or it was deleted somewhere else.
  if (job?.error || (gone && !deleting)) return <NotHere title={source.title} why={job?.error ?? null} />

  return (
    // With its two sides, on a wide screen, the desk is one screen: the heading stays and each side scrolls inside itself.
    <div className="flex flex-col gap-6 fills-screen:min-h-0 fills-screen:flex-1">
      <Heading source={source} job={job} deleting={deleting} onDeleting={setDeleting} onRenamed={cache.rename} />
      <VideoTrouble source={source} onSent={cache.refresh} />
      {source.status === "failed" ? <Failed source={source} onBegan={() => cache.began("listening")} /> : null}
      {source.status === "waiting" && !job ? <Astray /> : null}
      {wait ? (
        <Waiting {...wait} />
      ) : source.heard ? (
        <div
          data-fill-screen="wide"
          className={cn(
            "grid gap-8 lg:min-h-0 lg:flex-1 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]",
            waited && "animate-in duration-500 ease-out-strong fade-in",
          )}
        >
          <div className="flex min-w-0 flex-col gap-4 lg:min-h-0 lg:scroll-fade-y lg:overflow-y-auto">
            <Video source={source} attach={player.attach} cropAt={cropAt} captions={captions} onStale={cache.refresh} />
            <Said
              source={source}
              player={player}
              onAdded={(clip) => {
                cache.keepClip(clip)
                openClip(clip.id)
              }}
            />
          </div>
          {/* The room at its edges is for the rings of what is focused, which a side that scrolls would cut. */}
          <div className="flex min-w-0 flex-col gap-4 lg:-mx-2 lg:min-h-0 lg:scroll-fade-y lg:overflow-y-auto lg:px-2 lg:pb-2">
            <Clips
              source={source}
              cues={cues}
              player={player}
              open={open}
              onOpen={openClip}
              onChanged={cache.keepClip}
              onRemoved={(clipId) => {
                cache.dropClip(clipId)
                if (clipId === open) setChosen(null)
              }}
              onFrame={frame}
              onBegan={() => cache.began("choosing")}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}

/* In place of the desk when the video is gone from the studio, with the
   way back to where another can be brought. */
function NotHere({ title, why }: { title: string; why: string | null }) {
  const t = useTranslations("clipper.sourceDesk.notHere")
  return (
    <div className="flex flex-col gap-6">
      <BackToVideos />
      <Alert variant={why ? "destructive" : "warning"}>
        <WarningIcon />
        <AlertTitle>{why ? t("notTaken", { title }) : t("gone")}</AlertTitle>
        <AlertDescription>
          <p>{why ?? t("deleted")}</p>
          <Button variant="outline" size="sm" className="mt-3" nativeButton={false} render={<Link href="/studio/clipper" />}>
            <FilmSlateIcon data-icon="inline-start" />
            {why ? t("bringAgain") : t("bring")}
          </Button>
        </AlertDescription>
      </Alert>
    </div>
  )
}

function BackToVideos() {
  const t = useTranslations("clipper.sourceDesk")
  return (
    <Link
      href="/studio/clipper"
      className="flex w-fit items-center gap-1 text-xs text-muted-foreground outline-primary hover:text-foreground focus-visible:outline-2"
    >
      <ArrowLeftIcon className="size-3.5" />
      {t("allVideos")}
    </Link>
  )
}

/* The three steps a video goes through on its way to its first clips: its
   talk is taken out of it in this tab, written down, and clips are chosen. */
type Step = "taking" | "writing" | "choosing"
const AT: Record<Step, Wait["at"]> = { taking: 0, writing: 1, choosing: 2 }

/* What a video waits for until its first clips arrive: the step under
   way. Null when it waits for nothing: it has clips, it could not be
   written down, or it never arrived. */
function waitFor(source: SourceView, job: Bringing | null): Step | null {
  if (source.status === "waiting") {
    // Handed over from this tab a moment ago: the talk is being written down, before the studio's answer says so.
    return job ? (job.handedOver ? "writing" : "taking") : null
  }
  if (source.status === "listening") return "writing"
  if (source.status === "choosing" && source.clips.length === 0) return "choosing"
  return null
}

/* The step under way, in words, for the sheet to show (clipper.sourceDesk.waits).
   How far it is, is known only while this tab takes the talk out of the video. */
function useWait(step: Step | null, job: Bringing | null): Wait | null {
  const t = useTranslations("clipper.sourceDesk.waits")
  if (!step) return null
  const words = { at: AT[step], title: t(`${step}.title`), note: t(`${step}.note`) }
  return step === "taking" && job ? { ...words, progress: job.sound } : words
}

const TITLE = "font-heading text-2xl font-semibold tracking-tight"

/* The head of a video's page: the way back, the title with how long the
   video runs under it, and what can be done to the whole of it. */
function DeskHead({ title, runs, action }: { title: ReactNode; runs: ReactNode; action: ReactNode }) {
  return (
    <header className="flex flex-col gap-3">
      <BackToVideos />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {title}
          {runs}
        </div>
        {action}
      </div>
    </header>
  )
}

/* Under the title: how long the video runs and, while this tab is sending
   it, how far it has got. The line is there whether or not it has
   anything to say, so nothing under it moves when the video is up. */
function Runs({ durationMs, job }: { durationMs: number | null; job: Bringing | null }) {
  const t = useTranslations("clipper.sourceDesk.runs")
  const going = job !== null && !job.error && !job.videoDone && !job.videoError
  return (
    <div className="flex min-h-4 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground tabular-nums">
      {durationMs ? <span>{t("long", { length: clock(durationMs) })}</span> : null}
      {durationMs && going ? <span aria-hidden>·</span> : null}
      {going ? (
        <ProgressPrimitive.Root value={Math.round(job.video * 100)} className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <UploadSimpleIcon aria-hidden className="size-3.5 text-primary" />
          <ProgressLabel>{t("goingUp")}</ProgressLabel>
          {/* The line stays one line on a phone: the bar is left out there, and the number says it. */}
          <ProgressTrack className="hidden w-14 sm:flex">
            <ProgressIndicator />
          </ProgressTrack>
          {/* As wide as "100%", so the words after it stay where they are. */}
          <ProgressValue className="ml-0 w-[4ch]" />
          <span>{t("keepOpen")}</span>
        </ProgressPrimitive.Root>
      ) : null}
    </div>
  )
}

function Heading({
  source,
  job,
  deleting,
  onDeleting,
  onRenamed,
}: {
  source: SourceView
  /** What this tab is sending for the video, if anything. */
  job: Bringing | null
  deleting: boolean
  onDeleting: (deleting: boolean) => void
  onRenamed: (title: string) => void
}) {
  const router = useRouter()
  const t = useTranslations("clipper.sourceDesk.delete")
  const tCommon = useTranslations("common.actions")

  async function rename(name: string) {
    const result = await renameSourceAction(source.id, name)
    if (!result.ok) failed(result.message)
    else onRenamed(name.replace(/\s+/g, " ").trim())
    return result.ok
  }

  async function remove() {
    onDeleting(true)
    const result = await deleteSourceAction(source.id)
    if (!result.ok) {
      onDeleting(false)
      return failed(result.message)
    }
    // What this tab was still sending for it is stopped.
    forget(source.id)
    putAwayOf(source.id)
    router.push("/studio/clipper")
  }

  return (
    <DeskHead
      title={<EditableTitle title={source.title} what="video" as="h1" className={TITLE} onSave={rename} />}
      runs={<Runs durationMs={source.durationMs} job={job} />}
      action={
        <AlertDialog>
          <AlertDialogTrigger render={<Button variant="ghost" disabled={deleting} />}>
            {deleting ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
            {tCommon("delete")}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("title")}</AlertDialogTitle>
              <AlertDialogDescription>{t("body")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("keep")}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={remove}>
                {tCommon("delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      }
    />
  )
}

/* In the desk's place while the studio is asked for the video.

   Gone to straight from bringing the video, the page already knows what
   it will show: this tab is sending the video, so its title, its length
   and the step under way are all here. It shows exactly that, on the
   sheet the desk will show too, and the studio's answer changes nothing
   the creator can see.

   Opened any other way, it is the desk's own outline: the head, and the
   two sides at the sizes they will have. */
export function DeskLoading() {
  const job = useGoingTo()
  const tCommon = useTranslations("common.actions")
  const wait = useWait(job && !job.error ? (job.handedOver ? "writing" : "taking") : null, job)
  if (!job || job.error || !wait) return <DeskSkeleton />
  return (
    <div className="flex flex-col gap-6 fills-screen:min-h-0 fills-screen:flex-1">
      <DeskHead
        title={<EditableTitle title={job.title} what="video" as="h1" className={TITLE} disabled onSave={async () => false} />}
        runs={<Runs durationMs={job.durationMs} job={job} />}
        action={
          <Button variant="ghost" disabled>
            <TrashIcon data-icon="inline-start" />
            {tCommon("delete")}
          </Button>
        }
      />
      <Waiting {...wait} />
    </div>
  )
}

function DeskSkeleton() {
  const t = useTranslations("clipper.sourceDesk")
  return (
    <div role="status" className="flex flex-col gap-6 fills-screen:min-h-0 fills-screen:flex-1">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-20" />
        <div className="flex flex-col gap-1">
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="h-4 w-16" />
        </div>
      </div>
      <div data-fill-screen="wide" className="grid gap-8 lg:min-h-0 lg:flex-1 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 lg:min-h-0">
          {/* The player's frame, for a picture as wide as most are. */}
          <Skeleton className="mx-auto aspect-video w-[min(100%,calc(45dvh*16/9))] rounded-lg" />
          <div className="flex flex-col gap-3 lg:min-h-72 lg:flex-1">
            <div className="flex h-7 items-center justify-between">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-7 w-36" />
            </div>
            <Skeleton className="h-4 w-64 max-w-full" />
            <Skeleton className="h-96 rounded-lg lg:h-auto lg:min-h-0 lg:flex-1" />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3 lg:min-h-0">
          <div className="flex h-7 items-center justify-between">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-7 w-40" />
          </div>
          <Skeleton className="h-4 w-80 max-w-full" />
          <ClipRows />
        </div>
      </div>
    </div>
  )
}

/** Clips that are not here yet, as the lines they will be. */
function ClipRows() {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-start gap-3 rounded-lg border p-4">
          <Skeleton className="size-8 shrink-0" />
          <div className="flex flex-1 flex-col gap-2 py-0.5">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        </div>
      ))}
    </div>
  )
}

/* What is wrong with the video itself, when something is: its upload
   stopped, or never finished. The talk can be written down and its clips
   chosen without it; it is needed to watch them. A video that is going up
   as it should says so under the title (Runs), and nothing here. */
function VideoTrouble({ source, onSent }: { source: SourceView; onSent: () => void }) {
  const job = useBringingOf(source.id)
  const picker = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState(false)
  const t = useTranslations("clipper.sourceDesk.videoTrouble")

  async function send(file: File | undefined) {
    if (!file) return
    // The file first brought is known while its upload is unfinished: another one would not match what was written down.
    if (source.video.state === "uploading" && file.size !== source.video.bytes) {
      return failed(t("differentFile", { filename: source.video.filename }))
    }
    setSending(true)
    const result = await sendVideoAgain(source.id, file)
    setSending(false)
    if (!result.ok) return failed(result.message)
    onSent()
  }

  if (job && !job.error && !job.videoDone && !job.videoError) return null

  const stopped = job?.videoError ?? null
  // Sent whole from this tab a moment ago: the studio's answer saying so is on its way, and there is nothing to warn about.
  const sentHere = job?.videoDone ?? false
  const unfinished = source.video.state === "uploading" && !sentHere
  const missing = source.video.state === "missing" && source.status !== "waiting" && !sentHere
  if (!stopped && !unfinished && !missing) return null

  return (
    <Alert variant="warning">
      <WarningIcon />
      <AlertTitle>{stopped ? t("stopped") : unfinished ? t("unfinished") : t("missing")}</AlertTitle>
      <AlertDescription>
        <p>{stopped ?? (unfinished ? t("unfinishedBody") : t("missingBody"))}</p>
        <input
          ref={picker}
          type="file"
          accept={SOURCE_MIMES.join(",")}
          hidden
          onChange={(event) => {
            void send(event.target.files?.[0])
            event.target.value = ""
          }}
        />
        <Button variant="outline" size="sm" className="mt-3" disabled={sending} onClick={() => picker.current?.click()}>
          {sending ? <Spinner data-icon="inline-start" /> : <FilmSlateIcon data-icon="inline-start" />}
          {t("choose")}
        </Button>
      </AlertDescription>
    </Alert>
  )
}

/* A video that is waiting for its sound, in a tab that is not sending it. */
function Astray() {
  const t = useTranslations("clipper.sourceDesk.astray")
  return (
    <Alert variant="warning">
      <WarningIcon />
      <AlertTitle>{t("title")}</AlertTitle>
      <AlertDescription>{t("body")}</AlertDescription>
    </Alert>
  )
}

function Failed({ source, onBegan }: { source: SourceView; onBegan: () => void }) {
  const [asking, setAsking] = useState(false)
  const ask = useAsk()
  const t = useTranslations("clipper.sourceDesk.failed")
  const tCommon = useTranslations("common.actions")

  async function again() {
    setAsking(true)
    const refusal = await ask(`/api/clipper/sources/${source.id}/listen`)
    setAsking(false)
    if (refusal) return failed(refusal)
    onBegan()
  }

  return (
    <Alert variant="destructive">
      <WarningIcon />
      <AlertTitle>{t("title")}</AlertTitle>
      <AlertDescription>
        <p>{source.message ?? t("unknown")}</p>
        {source.retryable ? (
          <Button variant="outline" size="sm" className="mt-3" disabled={asking} onClick={again}>
            {asking ? <Spinner data-icon="inline-start" /> : <ArrowsClockwiseIcon data-icon="inline-start" />}
            {tCommon("tryAgain")}
          </Button>
        ) : (
          <p className="mt-1">{t("bringAgain")}</p>
        )}
      </AlertDescription>
    </Alert>
  )
}

/* The player. It plays the file this tab holds when there is one (the
   video may still be going up), and the studio's copy otherwise. The
   studio's address for its copy is good for a while only and comes anew
   each time the page asks after the source: the first one is kept, so the
   video is not started over under the viewer, and a newer one is taken
   only when the one in use stops working. */
function Video({
  source,
  attach,
  cropAt,
  captions,
  onStale,
}: {
  source: SourceView
  attach: (element: HTMLVideoElement | null) => void
  /** Where an upright crop falls, to draw on the picture, or null for none. */
  cropAt: Framing | null
  /** The captions of the clip that is playing, timed from its start, when it has them. */
  captions: { startMs: number; lines: ShownCue[] } | null
  onStale: () => void
}) {
  const local = useLocalUrl(source.id)
  // The player itself, for the captions to keep time by.
  const [element, setElement] = useState<HTMLVideoElement | null>(null)
  const hold = useCallback(
    (found: HTMLVideoElement | null) => {
      attach(found)
      setElement(found)
    },
    [attach],
  )
  const latest = source.video.state === "ready" ? source.video.url : null
  const [held, setHeld] = useState(latest)
  // The address that stopped working, and how often a newer one has been asked for: a file that will not play is not asked after for ever.
  const [stale, setStale] = useState<string | null>(null)
  const [renewals, setRenewals] = useState(0)
  if (latest && latest !== stale && (!held || held === stale)) setHeld(latest)
  const address = local ?? held
  // The picture's own size, from the studio or, for a file only this tab holds, from the player once it has read it.
  const known = source.video.state === "ready" && source.video.width && source.video.height ? source.video : null
  const [read, setRead] = useState<{ width: number; height: number } | null>(null)
  const t = useTranslations("clipper.sourceDesk.video")
  const picture = read ?? (known ? { width: known.width as number, height: known.height as number } : null)
  const shape = picture ? picture.width / picture.height : 16 / 9
  const kept = picture && cropAt !== null ? cropWindow(picture, cropAt.focus, cropAt.spread) : null

  if (!address) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
        {t("notYet")}
      </div>
    )
  }
  return (
    // As wide as the column, or narrower when that would make it taller than the screen allows: the frame is exactly the picture.
    <div
      className="relative mx-auto overflow-hidden rounded-lg bg-black"
      style={{ aspectRatio: shape, width: `min(100%, calc(45dvh * ${shape}))` }}
    >
      <video
        ref={hold}
        src={address}
        controls
        playsInline
        preload="metadata"
        className="size-full"
        onLoadedMetadata={(event) => {
          const { videoWidth: width, videoHeight: height } = event.currentTarget
          if (width && height) setRead({ width, height })
        }}
        onError={() => {
          if (local || !held || held === stale || renewals >= 2) return
          setStale(held)
          setRenewals(renewals + 1)
          onStale()
        }}
      />
      {kept && picture ? (
        // What an upright, cropped clip keeps: the rest of the picture is dimmed.
        <div
          aria-hidden
          className="pointer-events-none absolute border-2 border-white/90 shadow-[0_0_0_100vmax_rgb(0_0_0/0.55)]"
          style={{
            left: `${(kept.left / picture.width) * 100}%`,
            top: `${(kept.top / picture.height) * 100}%`,
            width: `${(kept.width / picture.width) * 100}%`,
            height: `${(kept.height / picture.height) * 100}%`,
          }}
        />
      ) : null}
      {captions && element ? (
        <Caption
          element={element}
          startMs={captions.startMs}
          lines={captions.lines}
          // Over the part of the picture an upright crop keeps, and over the middle otherwise.
          middle={kept && picture ? ((kept.left + kept.width / 2) / picture.width) * 100 : 50}
        />
      ) : null}
    </div>
  )
}

const TIBETAN = /[\u0f00-\u0fff]/

/* The caption of the moment, over the player, while a clip that has
   captions plays: the same lines, at the same times, as will be written
   on the made clip. It reads the player's clock on every frame, because
   the clock's own ticks come only four times a second, and draws again
   only when the line changes. The made clip sets its lines to its own
   width; this is for reading the words and their timing. */
function Caption({ element, startMs, lines, middle }: { element: HTMLVideoElement; startMs: number; lines: ShownCue[]; middle: number }) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    let frame = requestAnimationFrame(function watch() {
      setText(cueAt(lines, element.currentTime * 1000 - startMs)?.text ?? null)
      frame = requestAnimationFrame(watch)
    })
    return () => cancelAnimationFrame(frame)
  }, [element, startMs, lines])
  if (!text) return null
  return (
    <p
      lang={TIBETAN.test(text) ? "bo" : undefined}
      // Clear of the player's own controls along the bottom.
      className="pointer-events-none absolute bottom-[20%] w-max max-w-[70%] -translate-x-1/2 rounded-md bg-black/65 px-2 py-1 text-center text-xs/snug font-semibold text-balance text-white sm:text-sm/snug"
      style={{ left: `${middle}%` }}
    >
      {text}
    </p>
  )
}

/* What was said, to read and to press: a sentence plays the video from
   there. "Mark your own clip" turns pressing into choosing: the first
   sentence of a clip, then its last. */
function Said({
  source,
  player,
  onAdded,
}: {
  source: SourceView
  player: ReturnType<typeof usePlayer>
  onAdded: (clip: SourceView["clips"][number]) => void
}) {
  const { words, failed: unread } = useWords(source)
  const all = useMemo(() => (words ? sentences(words) : []), [words])
  const [marking, setMarking] = useState(false)
  const [marked, setMarked] = useState<Marked | null>(null)
  const [adding, setAdding] = useState(false)
  const clipRefusal = useClipRefusal()
  const t = useTranslations("clipper.sourceDesk.said")
  const lengthLabel = useLengthLabel()

  const { timeMs, playAt } = player
  const current = useMemo(() => {
    let low = 0
    let high = all.length - 1
    let found = -1
    while (low <= high) {
      const middle = (low + high) >> 1
      if (all[middle].start <= timeMs) {
        found = middle
        low = middle + 1
      } else high = middle - 1
    }
    return found < 0 ? null : all[found].number
  }, [all, timeMs])

  const pick = useCallback(
    (sentence: Sentence) => {
      if (!marking) return playAt(sentence.start)
      setMarked((before) =>
        !before || before.last !== null ? { first: sentence.number, last: null } : { first: before.first, last: sentence.number },
      )
    },
    [marking, playAt],
  )

  function leave() {
    setMarking(false)
    setMarked(null)
  }

  const first = marked ? Math.min(marked.first, marked.last ?? marked.first) : null
  const last = marked ? Math.max(marked.first, marked.last ?? marked.first) : null
  // Sentences are numbered from 1, in order.
  const cut = first !== null && last !== null ? { startMs: all[first - 1].start, endMs: all[last - 1].end } : null
  const refusal = cut && marked?.last !== null ? clipRefusal(cut) : null

  async function add() {
    if (first === null || last === null) return
    setAdding(true)
    const result = await addClipAction(source.id, first, last)
    setAdding(false)
    if (!result.ok) return failed(result.message)
    onAdded(result.clip)
    leave()
  }

  return (
    <section className="flex min-w-0 flex-col gap-3 lg:min-h-72 lg:flex-1" aria-label={t("title")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">{t("title")}</h2>
        {marking ? (
          <Button variant="ghost" size="sm" onClick={leave}>
            {t("stopMarking")}
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled={all.length === 0} onClick={() => setMarking(true)}>
            <PlusIcon data-icon="inline-start" />
            {t("markOwn")}
          </Button>
        )}
      </div>

      {marking ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-xs"
        >
          {!cut ? (
            <p>{t("pressFirst")}</p>
          ) : marked?.last === null ? (
            <p>{t("pressLast", { start: clock(cut.startMs) })}</p>
          ) : (
            <>
              <p className="tabular-nums">
                {t("marked", { start: clock(cut.startMs), end: clock(cut.endMs), length: lengthLabel(cut.endMs - cut.startMs) })}
                {refusal ? <span className="mt-1 block text-destructive">{refusal}</span> : null}
              </p>
              <Button size="sm" disabled={adding || refusal !== null} onClick={add}>
                {adding ? <Spinner data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />}
                {t("add")}
              </Button>
            </>
          )}
        </div>
      ) : null}

      {!marking ? (
        <p className="text-xs text-pretty text-muted-foreground">
          {source.clips.length > 0
            ? t.rich("pressTinted", {
                tint: (chunks) => <span className="rounded-xs bg-primary/10 px-1 text-foreground">{chunks}</span>,
              })
            : t("press")}
        </p>
      ) : null}

      {unread ? (
        <p className="text-xs text-muted-foreground">{t("unread")}</p>
      ) : !words ? (
        // The box the words will be in, at its size, so nothing under it moves when they come.
        <div role="status" className="flex h-96 flex-col gap-3 overflow-hidden rounded-lg border p-4 lg:h-auto lg:min-h-0 lg:flex-1">
          <span className="sr-only">{t("loading")}</span>
          {["w-full", "w-11/12", "w-4/5", "w-full", "w-3/4"].map((width, line) => (
            <Skeleton key={line} className={cn("h-4", width)} />
          ))}
        </div>
      ) : (
        <Transcript
          all={all}
          clips={source.clips}
          current={current}
          following={player.playing}
          marked={marked}
          onPick={pick}
          className="max-h-96 lg:max-h-none lg:min-h-0 lg:flex-1"
        />
      )}
    </section>
  )
}

/* The clips, as a list: each one a line to play and scan, and one of them
   open. "Propose clips again" sits at the head of the list, where the
   proposals it replaces are. */
function Clips({
  source,
  cues,
  player,
  open,
  onOpen,
  onChanged,
  onRemoved,
  onFrame,
  onBegan,
}: {
  source: SourceView
  /** The captions of the whole talk, once what was said has been read. */
  cues: Cue[] | null
  player: ReturnType<typeof usePlayer>
  /** The clip that is open, or null when none is. */
  open: string | null
  onOpen: (clipId: string | null) => void
  onChanged: (clip: SourceView["clips"][number]) => void
  onRemoved: (clipId: string) => void
  onFrame: (clipId: string, at: Framing | null) => void
  /** Clips are being proposed again. */
  onBegan: () => void
}) {
  const [proposing, setProposing] = useState(false)
  const t = useTranslations("clipper.sourceDesk.clips")
  const choosing = source.status === "choosing"
  const count = source.clips.length
  // The file the video was brought as, when the studio has a record of it.
  const expected = source.video.state === "missing" ? null : { bytes: source.video.bytes, filename: source.video.filename }

  return (
    <section className="flex flex-col gap-3" aria-label={t("title")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium">
          {t("title")}
          {count > 0 ? <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{count}</span> : null}
        </h2>
        {proposing ? null : (
          <Button variant="outline" size="sm" disabled={choosing} onClick={() => setProposing(true)}>
            <ArrowsClockwiseIcon data-icon="inline-start" />
            {t("proposeAgain")}
          </Button>
        )}
      </div>
      {proposing ? (
        <ProposeAgain
          source={source}
          onClose={() => setProposing(false)}
          onBegan={() => {
            setProposing(false)
            onBegan()
          }}
        />
      ) : null}

      {choosing && count > 0 ? (
        <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3.5" />
          {t("choosing")}
        </p>
      ) : null}
      {choosing && count === 0 ? <ClipRows /> : null}
      {!choosing && source.message ? (
        <Alert variant="warning">
          <WarningIcon />
          <AlertTitle>{count > 0 ? t("noNew") : t("none")}</AlertTitle>
          <AlertDescription>{source.message}</AlertDescription>
        </Alert>
      ) : null}
      {!choosing && !source.message && count === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ScissorsIcon />
            </EmptyMedia>
            <EmptyTitle>{t("emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("emptyBody")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      {count > 1 ? <p className="text-xs text-muted-foreground">{t("hint")}</p> : null}
      {source.clips.map((clip) => (
        <ClipCard
          key={clip.id}
          clip={clip}
          sourceId={source.id}
          expected={expected}
          cues={cues}
          player={player}
          open={clip.id === open}
          onOpen={(opened) => onOpen(opened ? clip.id : null)}
          onChanged={onChanged}
          onRemoved={onRemoved}
          onFrame={onFrame}
          onError={failed}
        />
      ))}
    </section>
  )
}

/* Asks for the proposals again, with another note on what to look for or
   another length. The clips the creator changed or marked stay; the
   untouched proposals are replaced. */
function ProposeAgain({ source, onClose, onBegan }: { source: SourceView; onClose: () => void; onBegan: () => void }) {
  const [note, setNote] = useState(source.note)
  const [longest, setLongest] = useState<Longest>(source.longestSeconds)
  const [asking, setAsking] = useState(false)
  const ask = useAsk()
  const t = useTranslations("clipper.sourceDesk.proposeAgain")
  const choosing = source.status === "choosing"

  async function propose() {
    setAsking(true)
    const refusal = await ask(`/api/clipper/sources/${source.id}/propose`, { note, longestSeconds: longest })
    setAsking(false)
    creditsChanged()
    if (refusal) return failed(refusal)
    onBegan()
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault()
        void propose()
      }}
    >
      <AskedFor note={note} longest={longest} onNote={setNote} onLongest={setLongest} disabled={asking} />
      <p className="text-xs text-muted-foreground">{t("kept")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={asking || choosing}>
          {asking ? <Spinner data-icon="inline-start" /> : <ArrowsClockwiseIcon data-icon="inline-start" />}
          {t("submit")}
        </Button>
        <Button type="button" variant="ghost" disabled={asking} onClick={onClose}>
          {t("notNow")}
        </Button>
      </div>
    </form>
  )
}
