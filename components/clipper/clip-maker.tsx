"use client"

import { useId, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { cn } from "cn"

import { captionClipAction, postClipAction, shapeClipAction } from "@/app/studio/clipper/actions"
import { useLocalFile } from "@/components/clipper/use-bringing"
import { useMakingOf } from "@/components/clipper/use-making"
import { CheckCircleIcon, DownloadSimpleIcon, FilmStripIcon, PaperPlaneTiltIcon, WarningIcon, XIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { playFrom } from "@/lib/clipper/bring"
import { clipCues, type Cue } from "@/lib/clipper/captions"
import { make, putAway } from "@/lib/clipper/making"
import {
  clock,
  madeOf,
  MAX_CAPTION_LENGTH,
  SHAPE_NAMES,
  SHAPES,
  SOURCE_MIMES,
  type ClipView,
  type Shape,
  type ShownCue,
} from "@/lib/clipper/rules"

/* The lower half of a clip's card: how its picture is shaped, whether its
   words are written on it, and the video made of it. Captions come from
   the same words the clip was cut from; the creator reads them here and
   puts right what was heard wrongly, before they are made part of the
   picture. The clip is made on the creator's own computer from
   the video file (lib/clipper/making.ts), so a tab that no longer holds
   the file asks for it once. A made clip can be saved or taken to
   Publish as a new post. A clip changed after it was made says so, and
   offers to make it again. */

const megabytes = (bytes: number) =>
  bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toLocaleString("en", { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1000))} KB`

export function ClipMaker({
  clip,
  sourceId,
  expected,
  cues,
  onChanged,
  onFrame,
  onError,
}: {
  clip: ClipView
  sourceId: string
  /** The video file the source was brought as, when the studio knows: another file would give a clip of something else. */
  expected: { bytes: number; filename: string } | null
  /** The captions of the whole talk, once what was said has been read; null until then. */
  cues: Cue[] | null
  onChanged: (clip: ClipView) => void
  /** Shows where the crop falls on the video: the focus while it is being dragged, or null for the clip's own. */
  onFrame: (focus: number | null) => void
  onError: (message: string) => void
}) {
  const router = useRouter()
  const job = useMakingOf(clip.id)
  const file = useLocalFile(sourceId)
  const picker = useRef<HTMLInputElement>(null)
  const [saving, setSaving] = useState(false)
  const [posting, setPosting] = useState(false)
  // The focus while the slider is held; the clip's own once it is let go and kept.
  const [dragged, setDragged] = useState<number | null>(null)
  const focus = dragged ?? clip.focus
  const working = job !== null && !job.error
  const lines = useMemo(() => (cues ? clipCues(cues, clip, clip.captionEdits) : null), [cues, clip])

  async function shape(to: Shape, at: number) {
    setSaving(true)
    const result = await shapeClipAction(clip.id, to, at)
    setSaving(false)
    setDragged(null)
    onFrame(null)
    if (!result.ok) return onError(result.message)
    onChanged(result.clip)
  }

  async function caption(on: boolean, edits = clip.captionEdits) {
    setSaving(true)
    const result = await captionClipAction(clip.id, on, edits)
    setSaving(false)
    if (!result.ok) return onError(result.message)
    onChanged(result.clip)
  }

  const begin = () => make(clip.id, sourceId, madeOf(clip), clip.captions ? lines : null)

  function start() {
    if (clip.captions && !lines) return onError("What was said is still being read. Try again in a moment.")
    if (file) begin()
    else picker.current?.click()
  }

  function chosen(picked: File | undefined) {
    if (!picked) return
    if (expected && picked.size !== expected.bytes) return onError(`That is a different file. Choose ${expected.filename}.`)
    playFrom(sourceId, picked)
    begin()
  }

  async function post() {
    setPosting(true)
    const result = await postClipAction(clip.id)
    if (!result.ok) {
      setPosting(false)
      return onError(result.message)
    }
    router.push(`/studio/publish/${result.postId}`)
  }

  return (
    <div className="flex flex-col gap-3 border-t pt-3">
      <fieldset className="flex flex-col gap-2" disabled={saving || working}>
        <legend className="mb-2 text-xs text-muted-foreground">Picture</legend>
        <div className="flex flex-wrap gap-1.5">
          {SHAPES.map((option) => (
            <label
              key={option}
              className={cn(
                "flex h-7 cursor-pointer items-center rounded-md border px-2 text-xs font-medium has-focus-visible:ring-1 has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:opacity-50",
                clip.shape === option ? "border-primary bg-primary/10 text-foreground" : "hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name={`shape-${clip.id}`}
                className="sr-only"
                checked={clip.shape === option}
                onChange={() => void shape(option, clip.focus)}
              />
              {SHAPE_NAMES[option]}
            </label>
          ))}
        </div>
        {clip.shape === "upright-crop" ? (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="shrink-0">Left</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={focus}
              aria-label={`Which part of the picture ${clip.title} shows`}
              className="h-1.5 min-w-0 flex-1 cursor-pointer accent-primary"
              onFocus={() => onFrame(null)}
              onChange={(event) => {
                const at = Number(event.target.value)
                setDragged(at)
                onFrame(at)
              }}
              onPointerUp={() => dragged !== null && dragged !== clip.focus && void shape("upright-crop", dragged)}
              onKeyUp={() => dragged !== null && dragged !== clip.focus && void shape("upright-crop", dragged)}
              onBlur={() => dragged !== null && dragged !== clip.focus && void shape("upright-crop", dragged)}
            />
            <span className="shrink-0">Right</span>
          </label>
        ) : null}
      </fieldset>

      <Captions
        clip={clip}
        lines={lines}
        disabled={saving || working}
        onSwitch={(on) => void caption(on)}
        onCorrect={(key, text) => void caption(true, { ...clip.captionEdits, [key]: text })}
      />

      <input
        ref={picker}
        type="file"
        accept={SOURCE_MIMES.join(",")}
        hidden
        onChange={(event) => {
          chosen(event.target.files?.[0])
          event.target.value = ""
        }}
      />

      {job && !job.error ? (
        <div className="flex items-end gap-2">
          <Progress className="min-w-0 flex-1" value={job.phase === "waiting" ? null : Math.round(job.progress * 100)}>
            <ProgressLabel>
              {job.phase === "waiting"
                ? "Waiting for the clip before it"
                : job.phase === "making"
                  ? "Making the clip"
                  : "Sending it to the studio"}
            </ProgressLabel>
            <ProgressValue>{(_, value) => (job.phase === "waiting" ? "" : `${value ?? 0}%`)}</ProgressValue>
          </Progress>
          <Button variant="ghost" size="icon-sm" aria-label={`Stop making ${clip.title}`} onClick={() => putAway(clip.id)}>
            <XIcon />
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {job?.error ? (
            <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
              <WarningIcon className="mt-0.5 size-3.5 shrink-0" />
              {job.error}
            </p>
          ) : null}
          {clip.file ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {clip.file.current ? <CheckCircleIcon className="size-3.5 shrink-0 text-primary" /> : null}
              {clip.file.current ? `Made, ${megabytes(clip.file.bytes)}` : "The video was made before you changed this clip."}
            </p>
          ) : !file ? (
            <p className="text-xs text-muted-foreground">
              Clips are made on this computer, from the video file.
              {expected ? ` You will be asked for ${expected.filename}.` : " You will be asked for it."}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {!clip.file || !clip.file.current ? (
              <Button size="sm" variant={clip.file ? "outline" : "default"} disabled={saving} onClick={start}>
                <FilmStripIcon data-icon="inline-start" />
                {clip.file ? "Make it again" : job?.error ? "Try again" : "Make the clip"}
              </Button>
            ) : null}
            {clip.file?.downloadUrl ? (
              <Button size="sm" variant="outline" nativeButton={false} render={<a href={clip.file.downloadUrl} download />}>
                <DownloadSimpleIcon data-icon="inline-start" />
                Download
              </Button>
            ) : null}
            {clip.file ? (
              <Button size="sm" variant={clip.file.current ? "default" : "outline"} disabled={posting} onClick={post}>
                {posting ? <Spinner data-icon="inline-start" /> : <PaperPlaneTiltIcon data-icon="inline-start" />}
                Post this clip
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}

/* Whether the clip's words are written on its picture, and the words
   themselves to check, a line as it will show at a time. A line that was
   heard wrongly is typed over; one emptied shows nothing. */
function Captions({
  clip,
  lines,
  disabled,
  onSwitch,
  onCorrect,
}: {
  clip: ClipView
  lines: ShownCue[] | null
  disabled: boolean
  onSwitch: (on: boolean) => void
  onCorrect: (key: number, text: string) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const corrected = Object.keys(clip.captionEdits).length
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <label htmlFor={`${id}-on`} className="flex cursor-pointer items-center gap-2 text-xs">
          <Checkbox id={`${id}-on`} checked={clip.captions} disabled={disabled} onCheckedChange={(on) => onSwitch(on === true)} />
          Write the words on the picture
        </label>
        {clip.captions && lines && lines.length > 0 ? (
          <Button variant="ghost" size="sm" aria-expanded={open} aria-controls={`${id}-lines`} onClick={() => setOpen(!open)}>
            {open ? "Hide the words" : corrected > 0 ? `Check the words (${corrected} changed)` : "Check the words"}
          </Button>
        ) : null}
      </div>
      {clip.captions && !open ? (
        <p className="text-xs text-muted-foreground">
          Play the clip to see them. Read them before you make it: a name or a term may have been heard wrongly.
        </p>
      ) : null}
      {clip.captions && open && lines ? (
        <ol id={`${id}-lines`} className="flex max-h-64 flex-col gap-1.5 overflow-y-auto rounded-md border p-2">
          {lines.map((line) => (
            // Keyed by its words too: once a correction is kept, the box holds what the studio kept.
            <li key={`${line.key}:${line.text}`} className="flex items-center gap-2">
              <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {clock(clip.startMs + line.startMs)}
              </span>
              <Input
                defaultValue={line.text}
                maxLength={MAX_CAPTION_LENGTH}
                placeholder="Nothing is shown here"
                disabled={disabled}
                aria-label={`The words shown at ${clock(clip.startMs + line.startMs)}`}
                className="h-7 text-xs"
                onBlur={(event) => {
                  const text = event.target.value.replace(/\s+/g, " ").trim()
                  if (text !== line.text) onCorrect(line.key, text)
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur()
                }}
              />
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
