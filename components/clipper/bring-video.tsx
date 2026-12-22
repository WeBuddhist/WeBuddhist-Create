"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { AskedFor } from "@/components/clipper/asked-for"
import { useBringing, useKeepTabOpen } from "@/components/clipper/use-bringing"
import { FilmSlateIcon, WarningIcon, XIcon } from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { bring, dismiss, type Bringing } from "@/lib/clipper/bring"
import { DEFAULT_LONGEST, MAX_SOURCE_MS, SOURCE_MIMES, type Longest } from "@/lib/clipper/rules"

/* Where a video is brought to the Clipper: pick the file, say what the
   clips should be about if you like, and the page moves on to the video's
   own page while it goes up (lib/clipper/bring.ts). Videos still on their
   way from this tab are listed underneath, so one can be found again from
   here. */
export function BringVideo({ ready }: { ready: boolean }) {
  const router = useRouter()
  const picker = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState("")
  const [longest, setLongest] = useState<Longest>(DEFAULT_LONGEST)
  const [opening, setOpening] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const jobs = useBringing()
  useKeepTabOpen()

  async function take(file: File | undefined) {
    if (!file || opening || !ready) return
    setRefusal(null)
    setOpening(true)
    const result = await bring(file, { note, longestSeconds: longest })
    if (result.ok) router.push(`/studio/clipper/${result.sourceId}`)
    else {
      setRefusal(result.message)
      setOpening(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!ready ? (
        <Alert variant="warning">
          <WarningIcon />
          <AlertTitle>Videos cannot be taken here yet</AlertTitle>
          <AlertDescription>The Clipper is not set up on this deployment.</AlertDescription>
        </Alert>
      ) : null}

      <div
        className={`flex flex-col gap-5 rounded-lg border p-5 ${over ? "border-primary bg-primary/5" : ""}`}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          void take(event.dataTransfer.files[0])
        }}
      >
        <AskedFor note={note} longest={longest} onNote={setNote} onLongest={setLongest} disabled={opening || !ready} />
        <input
          ref={picker}
          type="file"
          accept={SOURCE_MIMES.join(",")}
          hidden
          onChange={(event) => {
            void take(event.target.files?.[0])
            // So choosing the same file again is still a change.
            event.target.value = ""
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={opening || !ready} onClick={() => picker.current?.click()}>
            {opening ? <Spinner data-icon="inline-start" /> : <FilmSlateIcon data-icon="inline-start" />}
            Choose a video
          </Button>
          <p className="text-xs text-muted-foreground">
            MP4 or MOV, up to {MAX_SOURCE_MS / 60_000} minutes and 4 GB. Or drop the file here.
          </p>
        </div>
        {refusal ? (
          <Alert variant="destructive">
            <WarningIcon />
            <AlertTitle>That video was not taken</AlertTitle>
            <AlertDescription>{refusal}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {jobs.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {jobs.map((job) => (
            <li key={job.key}>
              <OnItsWay job={job} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function OnItsWay({ job }: { job: Bringing }) {
  if (job.error) {
    return (
      <Alert variant="destructive">
        <WarningIcon />
        <AlertTitle>{job.title} was not taken</AlertTitle>
        <AlertDescription>{job.error}</AlertDescription>
        <Button variant="ghost" size="icon-sm" className="absolute top-1 right-1" aria-label="Dismiss" onClick={() => dismiss(job.key)}>
          <XIcon />
        </Button>
      </Alert>
    )
  }
  return (
    <Link
      href={`/studio/clipper/${job.sourceId}`}
      className="block rounded-lg border p-4 -outline-offset-2 outline-primary hover:bg-muted/50 focus-visible:outline-2"
    >
      <Progress value={Math.round(job.video * 100)}>
        <ProgressLabel className="min-w-0 truncate font-medium">{job.title}</ProgressLabel>
        <ProgressValue>{(_, value) => (job.videoError ? "Stopped" : `Going up, ${value ?? 0}%`)}</ProgressValue>
      </Progress>
      <p className="mt-2 text-xs text-muted-foreground">
        {job.videoError ?? "Keep this tab open until it is up. You can open the video while you wait."}
      </p>
    </Link>
  )
}
