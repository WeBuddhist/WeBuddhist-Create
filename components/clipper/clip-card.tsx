"use client"

import { useState } from "react"

import { moveClipEdgeAction, removeClipAction, renameClipAction } from "@/app/studio/clipper/actions"
import { ClipMaker } from "@/components/clipper/clip-maker"
import { EditableTitle } from "@/components/clipper/editable-title"
import type { Player } from "@/components/clipper/use-player"
import { ArrowLeftIcon, ArrowRightIcon, PlayIcon, StopIcon, TrashIcon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { Cue } from "@/lib/clipper/captions"
import { putAway } from "@/lib/clipper/making"
import { clock, lengthLabel, type ClipView, type Edge } from "@/lib/clipper/rules"

/* One clip: its title, where it runs from and to, why it was proposed,
   and what can be done with it. Play it, give it another name, move
   either end by a sentence, or remove it; then shape its picture, have
   its words written on it, and have it made into a video
   (components/clipper/clip-maker.tsx). */
export function ClipCard({
  clip,
  sourceId,
  expected,
  cues,
  player,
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
  onChanged: (clip: ClipView) => void
  onRemoved: (clipId: string) => void
  /** Makes this the clip whose crop is drawn on the video, at this focus or (null) its own. */
  onFrame: (clipId: string, focus: number | null) => void
  onError: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const isPlaying = player.stretch?.clipId === clip.id

  async function move(edge: Edge, direction: "earlier" | "later") {
    setBusy(true)
    const result = await moveClipEdgeAction(clip.id, edge, direction)
    setBusy(false)
    if (!result.ok) return onError(result.message)
    onChanged(result.clip)
    // Heard at once: the few seconds around the end that moved.
    if (player.has) {
      const { startMs, endMs } = result.clip
      player.playStretch({ clipId: clip.id, startMs: edge === "start" ? startMs : Math.max(startMs, endMs - 4000), endMs })
    }
  }

  async function rename(name: string) {
    const result = await renameClipAction(clip.id, name)
    if (!result.ok) onError(result.message)
    else onChanged(result.clip)
    return result.ok
  }

  async function remove() {
    setBusy(true)
    const result = await removeClipAction(clip.id)
    setBusy(false)
    if (!result.ok) return onError(result.message)
    putAway(clip.id)
    onRemoved(clip.id)
  }

  function play() {
    onFrame(clip.id, null)
    player.playStretch({ clipId: clip.id, startMs: clip.startMs, endMs: clip.endMs })
  }

  return (
    <article className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-start gap-3">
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
            {clip.origin === "own" ? (
              <Badge variant="secondary">Yours</Badge>
            ) : clip.edited ? (
              <Badge variant="outline">Changed by you</Badge>
            ) : null}
          </p>
        </div>
      </div>

      {clip.reason ? <p className="text-xs/relaxed text-muted-foreground">{clip.reason}</p> : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
        <Ends label="Start" name={clip.title} busy={busy} onMove={(direction) => move("start", direction)} />
        <Ends label="End" name={clip.title} busy={busy} onMove={(direction) => move("end", direction)} />
        <Button variant="ghost" size="sm" className="ml-auto" disabled={busy} onClick={remove}>
          <TrashIcon data-icon="inline-start" />
          Remove
        </Button>
      </div>
      <ClipMaker
        clip={clip}
        sourceId={sourceId}
        expected={expected}
        cues={cues}
        onChanged={onChanged}
        onFrame={(focus) => onFrame(clip.id, focus)}
        onError={onError}
      />
    </article>
  )
}

/** The two buttons that move one end of a clip by a sentence. */
function Ends({
  label,
  name,
  busy,
  onMove,
}: {
  label: "Start" | "End"
  name: string
  busy: boolean
  onMove: (direction: "earlier" | "later") => void
}) {
  return (
    <span className="flex items-center gap-1">
      <span className="text-muted-foreground">{label}</span>
      <Button
        variant="outline"
        size="icon-sm"
        disabled={busy}
        aria-label={`${label} of ${name}: one sentence earlier`}
        title="One sentence earlier"
        onClick={() => onMove("earlier")}
      >
        <ArrowLeftIcon />
      </Button>
      <Button
        variant="outline"
        size="icon-sm"
        disabled={busy}
        aria-label={`${label} of ${name}: one sentence later`}
        title="One sentence later"
        onClick={() => onMove("later")}
      >
        <ArrowRightIcon />
      </Button>
    </span>
  )
}
