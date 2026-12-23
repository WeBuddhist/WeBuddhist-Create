"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"

import { postClipAction } from "@/app/studio/clipper/actions"
import { useLocalFile } from "@/components/clipper/use-bringing"
import { useMakingOf } from "@/components/clipper/use-making"
import { CheckCircleIcon, DownloadSimpleIcon, FilmStripIcon, InfoIcon, PaperPlaneTiltIcon, WarningIcon, XIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { playFrom } from "@/lib/clipper/bring"
import { make, putAway } from "@/lib/clipper/making"
import { madeOf, SOURCE_MIMES, type ClipView, type ShownCue } from "@/lib/clipper/rules"

/* The foot of an open clip: the video made of it. The clip is made on
   the creator's own computer from the video file
   (lib/clipper/making.ts), so a tab that no longer holds the file asks
   for it once. A made clip can be saved or taken to Publish as a new
   post. A clip changed after it was made says so, and offers to make it
   again. */

const megabytes = (bytes: number) =>
  bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toLocaleString("en", { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1000))} KB`

export function ClipMaker({
  clip,
  sourceId,
  expected,
  lines,
  onError,
}: {
  clip: ClipView
  sourceId: string
  /** The video file the source was brought as, when the studio knows: another file would give a clip of something else. */
  expected: { bytes: number; filename: string } | null
  /** The clip's captions as they stand, once what was said has been read; null until then. */
  lines: ShownCue[] | null
  onError: (message: string) => void
}) {
  const router = useRouter()
  const job = useMakingOf(clip.id)
  const file = useLocalFile(sourceId)
  const picker = useRef<HTMLInputElement>(null)
  const [posting, setPosting] = useState(false)
  const [, leave] = useTransition()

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
    // The button is let go in the same step that shows the post: this page is kept as it was left, for when the creator comes back.
    leave(() => {
      router.push(`/studio/publish/${result.postId}`)
      setPosting(false)
    })
  }

  if (job && !job.error) {
    return (
      <div className="flex min-w-0 flex-1 items-end gap-2">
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
    )
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2.5">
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
      {job?.error ? (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
          <WarningIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {job.error}
        </p>
      ) : null}
      {clip.file ? (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          {clip.file.current ? (
            <CheckCircleIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-primary" />
          ) : (
            <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          )}
          {clip.file.current ? `Made, ${megabytes(clip.file.bytes)}` : "The video was made before you changed this clip."}
        </p>
      ) : !file ? (
        <p className="text-xs text-pretty text-muted-foreground">
          Clips are made on this computer, from the video file.
          {expected ? ` You will be asked for ${expected.filename}.` : " You will be asked for it."}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {!clip.file || !clip.file.current ? (
          <Button size="sm" variant={clip.file ? "outline" : "default"} onClick={start}>
            <FilmStripIcon data-icon="inline-start" />
            {clip.file ? "Make it again" : job?.error ? "Try again" : "Make the clip"}
          </Button>
        ) : null}
        {clip.file ? (
          <Button size="sm" variant={clip.file.current ? "default" : "outline"} disabled={posting} onClick={post}>
            {posting ? <Spinner data-icon="inline-start" /> : <PaperPlaneTiltIcon data-icon="inline-start" />}
            Post this clip
          </Button>
        ) : null}
        {clip.file?.downloadUrl ? (
          <Button size="sm" variant="outline" nativeButton={false} render={<a href={clip.file.downloadUrl} download />}>
            <DownloadSimpleIcon data-icon="inline-start" />
            Download
          </Button>
        ) : null}
      </div>
    </div>
  )
}
