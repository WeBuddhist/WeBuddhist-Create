"use client"

import { useRef, useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import { useRouter } from "@/i18n/navigation"
import { cn } from "cn"

import { AskedFor } from "@/components/clipper/asked-for"
import { useVideoSize } from "@/components/clipper/measures"
import { useSourceRefusal } from "@/components/clipper/refusals"
import { useBringing, useKeepTabOpen } from "@/components/clipper/use-bringing"
import { FilmSlateIcon, FilmStripIcon, ScissorsIcon, UploadSimpleIcon, WarningIcon, XIcon } from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { arrived, bring, dismiss, goingTo, type Bringing } from "@/lib/clipper/bring"
import { DEFAULT_LONGEST, MAX_SOURCE_MS, SOURCE_MIMES, type Longest } from "@/lib/clipper/rules"

/* Where a video is brought to the Clipper, in two steps. First the file:
   a place to drop it, or a button to choose it. Then, with the file in
   hand, what the clips should be about and how long they may be, both
   with an answer already given, and "Bring this video": the page moves
   on to the video's own page while it goes up (lib/clipper/bring.ts). A
   file the Clipper cannot take is refused the moment it is picked.
   Videos still on their way from this tab are listed underneath, so one
   can be found again from here. The one being brought just now is not
   among them until the page has moved on: its own page is about to say
   all of it, and a line appearing here for a moment would only be in
   the way. */

export function BringVideo({ ready }: { ready: boolean }) {
  const router = useRouter()
  const t = useTranslations("clipper.bringVideo")
  const sizeOf = useVideoSize()
  const picker = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState("")
  const [longest, setLongest] = useState<Longest>(DEFAULT_LONGEST)
  const [opening, setOpening] = useState(false)
  const [, leave] = useTransition()
  const [refusal, setRefusal] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  // The videos that were on their way when this one was brought: the list is held at those until the page has moved on.
  const [before, setBefore] = useState<ReadonlySet<string> | null>(null)
  // The ones still on their way, or stopped: a video that has arrived is in the list of videos.
  const underway = useBringing().filter((job) => !arrived(job))
  const jobs = before ? underway.filter((job) => before.has(job.key)) : underway
  useKeepTabOpen()
  const refusalFor = useSourceRefusal()

  function pick(picked: File | undefined) {
    if (!picked || opening || !ready) return
    const refused = refusalFor(picked)
    setRefusal(refused)
    if (!refused) setFile(picked)
  }

  async function take() {
    if (!file || opening || !ready) return
    setRefusal(null)
    setOpening(true)
    setBefore(new Set(underway.map((job) => job.key)))
    const result = await bring(file, { note, longestSeconds: longest })
    if (result.ok) {
      // Its page shows where the video stands from the first moment (components/clipper/source-desk.tsx, DeskLoading).
      goingTo(result.sourceId)
      // This page is kept as it was left, and shown again when the creator comes back to it. The form is emptied in the
      // same step that shows the video's page, so that it neither empties before their eyes nor offers the video again.
      leave(() => {
        router.push(`/studio/clipper/${result.sourceId}`)
        setFile(null)
        setNote("")
        setLongest(DEFAULT_LONGEST)
        setOpening(false)
        setBefore(null)
      })
    } else {
      setRefusal(result.message)
      setOpening(false)
      setBefore(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!ready ? (
        <Alert variant="warning">
          <WarningIcon />
          <AlertTitle>{t("notReady.title")}</AlertTitle>
          <AlertDescription>{t("notReady.body")}</AlertDescription>
        </Alert>
      ) : null}

      <input
        ref={picker}
        type="file"
        accept={SOURCE_MIMES.join(",")}
        hidden
        onChange={(event) => {
          pick(event.target.files?.[0])
          // So choosing the same file again is still a change.
          event.target.value = ""
        }}
      />
      <div
        className={cn(
          "@container rounded-lg border",
          file ? "p-5" : "border-dashed border-muted-foreground/40 p-5",
          over && "border-primary bg-primary/5",
        )}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          pick(event.dataTransfer.files[0])
        }}
      >
        {file ? (
          <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault()
              void take()
            }}
          >
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                <FilmStripIcon aria-hidden className="size-5" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{sizeOf(file.size)}</p>
              </div>
              <Button type="button" variant="ghost" size="sm" disabled={opening} onClick={() => picker.current?.click()}>
                {t("chooseAnother")}
              </Button>
            </div>
            <AskedFor note={note} longest={longest} onNote={setNote} onLongest={setLongest} disabled={opening} />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button type="submit" disabled={opening}>
                {opening ? <Spinner data-icon="inline-start" /> : <ScissorsIcon data-icon="inline-start" />}
                {t("bring")}
              </Button>
              <Button type="button" variant="ghost" disabled={opening} onClick={() => setFile(null)}>
                {t("notNow")}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col items-start gap-4 @lg:flex-row @lg:items-center">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
              <UploadSimpleIcon aria-hidden className="size-5" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-sm font-medium">{t("drop")}</p>
              <p className="text-xs text-muted-foreground">{t("limits", { minutes: MAX_SOURCE_MS / 60_000 })}</p>
            </div>
            <Button type="button" disabled={!ready} onClick={() => picker.current?.click()}>
              <FilmSlateIcon data-icon="inline-start" />
              {t("choose")}
            </Button>
          </div>
        )}
        {refusal ? (
          <Alert variant="destructive" className="mt-4">
            <WarningIcon />
            <AlertTitle>{t("notTaken")}</AlertTitle>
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
  const t = useTranslations("clipper.bringVideo.onItsWay")
  if (job.error) {
    return (
      <Alert variant="destructive">
        <WarningIcon />
        <AlertTitle>{t("notTaken", { title: job.title })}</AlertTitle>
        <AlertDescription>{job.error}</AlertDescription>
        <Button
          variant="ghost"
          size="icon-sm"
          className="absolute top-1 right-1"
          aria-label={t("dismiss")}
          onClick={() => dismiss(job.key)}
        >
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
        <ProgressValue>{(_, value) => (job.videoError ? t("stopped") : t("goingUp", { percent: value ?? 0 }))}</ProgressValue>
      </Progress>
      <p className="mt-2 text-xs text-muted-foreground">{job.videoError ?? t("keepOpen")}</p>
    </Link>
  )
}
