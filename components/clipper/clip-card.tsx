"use client"

import { useId, useMemo, useRef, useState, type ReactNode } from "react"
import { useTranslations } from "next-intl"
import { cn } from "cn"

import { moveClipEdgeAction, removeClipAction, renameClipAction, type ClipResult } from "@/app/[locale]/studio/clipper/actions"
import { ClipCaptions } from "@/components/clipper/clip-captions"
import { ClipMaker } from "@/components/clipper/clip-maker"
import { ClipPicture } from "@/components/clipper/clip-picture"
import { EditableTitle } from "@/components/clipper/editable-title"
import { useLengthLabel } from "@/components/clipper/measures"
import { useMakingOf } from "@/components/clipper/use-making"
import type { Player } from "@/components/clipper/use-player"
import { hope, settle } from "@/components/clipper/use-source"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CaretDownIcon,
  CheckCircleIcon,
  ImageIcon,
  PlayIcon,
  ScissorsIcon,
  SparkleIcon,
  StopIcon,
  SubtitlesIcon,
  TrashIcon,
  WarningIcon,
  type Icon,
} from "@/components/icons"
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
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { clipCues, type Cue } from "@/lib/clipper/captions"
import { putAway, type Making } from "@/lib/clipper/making"
import { clock, type ClipView, type Edge, type Framing } from "@/lib/clipper/rules"

/* One clip. Closed, it is a line to scan: play it, read its title, where
   it runs and how it stands. Open, it is worked on from top to bottom:
   why it was proposed, where it starts and ends, how its picture is
   shaped, whether its words are written on it, and at the foot the video
   made of it. One clip is open at a time (components/clipper/source-desk.tsx),
   so a talk with ten clips is still a list. */
export function ClipCard({
  clip,
  sourceId,
  expected,
  cues,
  player,
  open,
  onOpen,
  onChanged,
  onRemoved,
  onFrame,
  onError,
}: {
  clip: ClipView
  sourceId: string
  /** The video file the source was brought as, when the studio knows. */
  expected: { bytes: number; filename: string } | null
  /** The captions of the whole talk, once what was said has been read. */
  cues: Cue[] | null
  player: Player
  open: boolean
  onOpen: (open: boolean) => void
  onChanged: (clip: ClipView) => void
  onRemoved: (clipId: string) => void
  /** Makes this the clip whose crop is drawn on the video, at this framing or (null) its own. */
  onFrame: (clipId: string, at: Framing | null) => void
  onError: (message: string) => void
}) {
  const body = useId()
  const t = useTranslations("clipper.clipCard")
  const lengthLabel = useLengthLabel()
  const job = useMakingOf(clip.id)
  const isPlaying = player.stretch?.clipId === clip.id

  async function rename(name: string) {
    const result = await renameClipAction(clip.id, name)
    if (!result.ok) onError(result.message)
    else onChanged(result.clip)
    return result.ok
  }

  function play() {
    onFrame(clip.id, null)
    player.playStretch({ clipId: clip.id, startMs: clip.startMs, endMs: clip.endMs })
  }

  return (
    <article className={cn("@container rounded-lg border", open && "border-foreground/25")}>
      <div className="flex items-start gap-3 p-4">
        <Button
          size="icon"
          variant={isPlaying ? "secondary" : "outline"}
          disabled={!player.has}
          aria-label={isPlaying ? t("stop", { title: clip.title }) : t("play", { title: clip.title })}
          onClick={() => (isPlaying ? player.stop() : play())}
        >
          {isPlaying ? <StopIcon /> : <PlayIcon />}
        </Button>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <EditableTitle title={clip.title} what="clip" className="text-sm font-medium" onSave={rename} />
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span>{t("range", { start: clock(clip.startMs), end: clock(clip.endMs) })}</span>
            <span aria-hidden>·</span>
            <span>{lengthLabel(clip.endMs - clip.startMs)}</span>
            <Standing clip={clip} job={job} />
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0"
          aria-expanded={open}
          aria-controls={open ? body : undefined}
          aria-label={open ? t("closeLabel", { title: clip.title }) : t("openLabel", { title: clip.title })}
          onClick={() => onOpen(!open)}
        >
          {open ? t("close") : t("open")}
          <CaretDownIcon data-icon="inline-end" className={open ? "rotate-180" : undefined} />
        </Button>
      </div>
      {open ? (
        <Work
          id={body}
          clip={clip}
          sourceId={sourceId}
          expected={expected}
          cues={cues}
          player={player}
          working={job !== null && !job.error}
          onChanged={onChanged}
          onRemoved={onRemoved}
          onFrame={(at) => onFrame(clip.id, at)}
          onError={onError}
        />
      ) : null}
    </article>
  )
}

/** How a clip stands, in a word or two beside its times: whose it is, and whether a video has been made of it. */
function Standing({ clip, job }: { clip: ClipView; job: Making | null }) {
  const t = useTranslations("clipper.clipCard.standing")
  return (
    <>
      {clip.origin === "own" ? (
        <Badge variant="secondary">{t("yours")}</Badge>
      ) : clip.edited && (!clip.file || clip.file.current) ? (
        // A clip changed since its video was made says that instead, below.
        <Badge variant="outline">{t("changedByYou")}</Badge>
      ) : null}
      {job && !job.error ? (
        <Badge variant="outline">
          <Spinner aria-hidden role={undefined} aria-label={undefined} className="size-3" />
          {job.phase === "making" ? t("making", { percent: Math.round(job.progress * 100) }) : t(job.phase)}
        </Badge>
      ) : job?.error ? (
        <Badge variant="destructive">
          <WarningIcon aria-hidden />
          {t("notMade")}
        </Badge>
      ) : clip.file?.current ? (
        <Badge variant="outline" className="border-primary/30 text-foreground">
          <CheckCircleIcon aria-hidden className="text-primary" />
          {t("made")}
        </Badge>
      ) : clip.file ? (
        <Badge variant="outline">{t("changedSinceMade")}</Badge>
      ) : null}
    </>
  )
}

/* The open clip. Every change (an end moved, another shape, captions) is
   kept as it is made. A change to the picture or the captions shows at
   once, while the studio keeps it, and the studio's answer takes its
   place; an end is moved by the studio, which knows where the sentences
   are. Nothing can be changed while the clip is being made into a video. */
function Work({
  id,
  clip,
  sourceId,
  expected,
  cues,
  player,
  working,
  onChanged,
  onRemoved,
  onFrame,
  onError,
}: {
  id: string
  clip: ClipView
  sourceId: string
  expected: { bytes: number; filename: string } | null
  cues: Cue[] | null
  player: Player
  /** Whether the clip is being made into a video. */
  working: boolean
  onChanged: (clip: ClipView) => void
  onRemoved: (clipId: string) => void
  onFrame: (at: Framing | null) => void
  onError: (message: string) => void
}) {
  const t = useTranslations("clipper.clipCard")
  const [moving, setMoving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const lines = useMemo(() => (cues ? clipCues(cues, clip, clip.captionEdits) : null), [cues, clip])
  // Counts the changes sent, so that only the answer to the last one decides what shows.
  const turn = useRef(0)

  /* Keeps a change. `hoped` is what the change makes of the clip, to show
     while the studio keeps it. Answers with the clip as the studio has
     it, or null when the change was not kept. */
  async function keep(change: () => Promise<ClipResult>, hoped?: Partial<ClipView>): Promise<ClipView | null> {
    const mine = ++turn.current
    if (hoped) hope({ ...clip, ...hoped })
    let result: ClipResult
    try {
      result = await change()
    } catch {
      result = { ok: false, message: t("unreachable") }
    }
    if (result.ok) onChanged(result.clip)
    else onError(result.message)
    // An earlier answer would put back what has been changed since: the clip is shown as hoped until the last one is in.
    if (mine === turn.current) settle(clip.id)
    return result.ok ? result.clip : null
  }

  const save = async (change: () => Promise<ClipResult>, hoped?: Partial<ClipView>) => (await keep(change, hoped)) !== null

  async function move(edge: Edge, direction: "earlier" | "later") {
    setMoving(true)
    const moved = await keep(() => moveClipEdgeAction(clip.id, edge, direction))
    setMoving(false)
    // Heard at once: the few seconds around the end that moved.
    if (moved && player.has) {
      const { startMs, endMs } = moved
      player.playStretch({ clipId: clip.id, startMs: edge === "start" ? startMs : Math.max(startMs, endMs - 4000), endMs })
    }
  }

  async function remove() {
    setRemoving(true)
    let result: Awaited<ReturnType<typeof removeClipAction>>
    try {
      result = await removeClipAction(clip.id)
    } catch {
      result = { ok: false, message: t("unreachable") }
    }
    if (!result.ok) {
      setRemoving(false)
      return onError(result.message)
    }
    settle(clip.id)
    putAway(clip.id)
    onRemoved(clip.id)
  }

  return (
    <div id={id} className="flex flex-col gap-5 border-t p-4">
      {clip.reason ? (
        <p className="flex items-start gap-2 text-xs/relaxed text-pretty text-muted-foreground">
          <SparkleIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            <span className="sr-only">{t("whyProposed")} </span>
            {clip.reason}
          </span>
        </p>
      ) : null}

      <Part icon={ScissorsIcon} title={t("startEnd.title")} note={t("startEnd.note")}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <End
            edge="start"
            name={clip.title}
            at={clip.startMs}
            disabled={working || moving}
            onMove={(direction) => move("start", direction)}
          />
          <End edge="end" name={clip.title} at={clip.endMs} disabled={working || moving} onMove={(direction) => move("end", direction)} />
        </div>
      </Part>

      <Part icon={ImageIcon} title={t("picture")}>
        <ClipPicture clip={clip} disabled={working} save={save} onFrame={onFrame} />
      </Part>

      <Part icon={SubtitlesIcon} title={t("captions")}>
        <ClipCaptions clip={clip} lines={lines} disabled={working} save={save} />
      </Part>

      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-4 border-t pt-4">
        <ClipMaker clip={clip} sourceId={sourceId} expected={expected} lines={lines} onError={onError} />
        <Remove clip={clip} removing={removing} onRemove={remove} />
      </div>
    </div>
  )
}

/** A part of the work on a clip, under its own small heading. */
function Part({ icon: PartIcon, title, note, children }: { icon: Icon; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h4 className="flex items-center gap-1.5 text-xs font-medium">
          <PartIcon aria-hidden className="size-3.5 text-muted-foreground" />
          {title}
        </h4>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
      {children}
    </section>
  )
}

/** One end of a clip: the time it is at, between the two buttons that move it by a sentence. */
function End({
  edge,
  name,
  at,
  disabled,
  onMove,
}: {
  edge: Edge
  name: string
  at: number
  disabled: boolean
  onMove: (direction: "earlier" | "later") => void
}) {
  const t = useTranslations("clipper.clipCard.startEnd")
  return (
    <span className="flex items-center gap-1.5">
      <span className="min-w-8 text-muted-foreground">{t(edge)}</span>
      <Button
        variant="outline"
        size="icon-sm"
        disabled={disabled}
        aria-label={t(`${edge}Earlier`, { title: name })}
        title={t("earlier")}
        onClick={() => onMove("earlier")}
      >
        <ArrowLeftIcon />
      </Button>
      <span className="min-w-9 text-center font-medium tabular-nums">{clock(at)}</span>
      <Button
        variant="outline"
        size="icon-sm"
        disabled={disabled}
        aria-label={t(`${edge}Later`, { title: name })}
        title={t("later")}
        onClick={() => onMove("later")}
      >
        <ArrowRightIcon />
      </Button>
    </span>
  )
}

/* Removes the clip. A clip that is only a passage goes at once: it can be
   marked or proposed again. One with a video made of it asks first,
   because the video goes with it. */
function Remove({ clip, removing, onRemove }: { clip: ClipView; removing: boolean; onRemove: () => void }) {
  const t = useTranslations("clipper.clipCard.remove")
  const tCommon = useTranslations("common.actions")
  const disabled = removing
  const label = t("label", { title: clip.title })
  const button = (
    <>
      {removing ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
      {tCommon("remove")}
    </>
  )
  if (!clip.file) {
    return (
      <Button variant="ghost" size="sm" disabled={disabled} aria-label={label} onClick={onRemove}>
        {button}
      </Button>
    )
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="sm" disabled={disabled} aria-label={label} />}>{button}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("body", { title: clip.title })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("keep")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onRemove}>
            {t("confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
