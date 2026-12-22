"use client"

import { useId, useMemo, useState, type ReactNode } from "react"
import { cn } from "cn"

import { moveClipEdgeAction, removeClipAction, renameClipAction, type ClipResult } from "@/app/studio/clipper/actions"
import { ClipCaptions } from "@/components/clipper/clip-captions"
import { ClipMaker } from "@/components/clipper/clip-maker"
import { ClipPicture } from "@/components/clipper/clip-picture"
import { EditableTitle } from "@/components/clipper/editable-title"
import { useMakingOf } from "@/components/clipper/use-making"
import type { Player } from "@/components/clipper/use-player"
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
import { clock, lengthLabel, type ClipView, type Edge, type Framing } from "@/lib/clipper/rules"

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
          aria-label={isPlaying ? `Stop ${clip.title}` : `Play ${clip.title}`}
          onClick={() => (isPlaying ? player.stop() : play())}
        >
          {isPlaying ? <StopIcon /> : <PlayIcon />}
        </Button>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <EditableTitle title={clip.title} what="clip" className="text-sm font-medium" onSave={rename} />
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span>
              {clock(clip.startMs)} to {clock(clip.endMs)}
            </span>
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
          aria-label={open ? `Close ${clip.title}` : `Open ${clip.title}`}
          onClick={() => onOpen(!open)}
        >
          {open ? "Close" : "Open"}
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
  return (
    <>
      {clip.origin === "own" ? (
        <Badge variant="secondary">Yours</Badge>
      ) : clip.edited && (!clip.file || clip.file.current) ? (
        // A clip changed since its video was made says that instead, below.
        <Badge variant="outline">Changed by you</Badge>
      ) : null}
      {job && !job.error ? (
        <Badge variant="outline">
          <Spinner aria-hidden role={undefined} aria-label={undefined} className="size-3" />
          {job.phase === "waiting" ? "Waiting its turn" : job.phase === "making" ? `Making, ${Math.round(job.progress * 100)}%` : "Sending"}
        </Badge>
      ) : job?.error ? (
        <Badge variant="destructive">
          <WarningIcon aria-hidden />
          Not made
        </Badge>
      ) : clip.file?.current ? (
        <Badge variant="outline" className="border-primary/30 text-foreground">
          <CheckCircleIcon aria-hidden className="text-primary" />
          Made
        </Badge>
      ) : clip.file ? (
        <Badge variant="outline">Changed since made</Badge>
      ) : null}
    </>
  )
}

/* The open clip. Every change (an end moved, another shape, captions) is
   kept as it is made, one at a time, and nothing can be changed while the
   clip is being made into a video. */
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
  const [saving, setSaving] = useState(false)
  const lines = useMemo(() => (cues ? clipCues(cues, clip, clip.captionEdits) : null), [cues, clip])
  const held = saving || working

  async function save(change: () => Promise<ClipResult>) {
    setSaving(true)
    const result = await change()
    setSaving(false)
    if (!result.ok) {
      onError(result.message)
      return false
    }
    onChanged(result.clip)
    return true
  }

  async function move(edge: Edge, direction: "earlier" | "later") {
    setSaving(true)
    const result = await moveClipEdgeAction(clip.id, edge, direction)
    setSaving(false)
    if (!result.ok) return onError(result.message)
    onChanged(result.clip)
    // Heard at once: the few seconds around the end that moved.
    if (player.has) {
      const { startMs, endMs } = result.clip
      player.playStretch({ clipId: clip.id, startMs: edge === "start" ? startMs : Math.max(startMs, endMs - 4000), endMs })
    }
  }

  async function remove() {
    setSaving(true)
    const result = await removeClipAction(clip.id)
    setSaving(false)
    if (!result.ok) return onError(result.message)
    putAway(clip.id)
    onRemoved(clip.id)
  }

  return (
    <div id={id} className="flex flex-col gap-5 border-t p-4">
      {clip.reason ? (
        <p className="flex items-start gap-2 text-xs/relaxed text-pretty text-muted-foreground">
          <SparkleIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            <span className="sr-only">Why it was proposed: </span>
            {clip.reason}
          </span>
        </p>
      ) : null}

      <Part icon={ScissorsIcon} title="Start and end" note="Each press moves an end by one sentence, and plays it.">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <End label="Start" name={clip.title} at={clip.startMs} disabled={held} onMove={(direction) => move("start", direction)} />
          <End label="End" name={clip.title} at={clip.endMs} disabled={held} onMove={(direction) => move("end", direction)} />
        </div>
      </Part>

      <Part icon={ImageIcon} title="Picture">
        <ClipPicture clip={clip} disabled={held} save={save} onFrame={onFrame} />
      </Part>

      <Part icon={SubtitlesIcon} title="Captions">
        <ClipCaptions clip={clip} lines={lines} disabled={held} save={save} />
      </Part>

      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-4 border-t pt-4">
        <ClipMaker clip={clip} sourceId={sourceId} expected={expected} lines={lines} saving={saving} onError={onError} />
        <Remove clip={clip} disabled={saving} onRemove={remove} />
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
  label,
  name,
  at,
  disabled,
  onMove,
}: {
  label: "Start" | "End"
  name: string
  at: number
  disabled: boolean
  onMove: (direction: "earlier" | "later") => void
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="w-8 text-muted-foreground">{label}</span>
      <Button
        variant="outline"
        size="icon-sm"
        disabled={disabled}
        aria-label={`${label} of ${name}: one sentence earlier`}
        title="One sentence earlier"
        onClick={() => onMove("earlier")}
      >
        <ArrowLeftIcon />
      </Button>
      <span className="min-w-9 text-center font-medium tabular-nums">{clock(at)}</span>
      <Button
        variant="outline"
        size="icon-sm"
        disabled={disabled}
        aria-label={`${label} of ${name}: one sentence later`}
        title="One sentence later"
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
function Remove({ clip, disabled, onRemove }: { clip: ClipView; disabled: boolean; onRemove: () => void }) {
  const button = (
    <>
      <TrashIcon data-icon="inline-start" />
      Remove
    </>
  )
  if (!clip.file) {
    return (
      <Button variant="ghost" size="sm" disabled={disabled} aria-label={`Remove ${clip.title}`} onClick={onRemove}>
        {button}
      </Button>
    )
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" size="sm" disabled={disabled} aria-label={`Remove ${clip.title}`} />}>
        {button}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove this clip?</AlertDialogTitle>
          <AlertDialogDescription>
            “{clip.title}” and the video made of it are removed from the studio. A post that already carries the video keeps it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onRemove}>
            Remove clip
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
