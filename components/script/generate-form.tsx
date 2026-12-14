"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { BooksIcon, MagnifyingGlassIcon, PenNibIcon, WarningCircleIcon } from "@phosphor-icons/react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ScriptText } from "@/components/script/script-text"
import { useGenerate, type Run } from "@/components/script/use-generate"
import { DEFAULT_DURATION, durationLabel, DURATIONS, isDuration, MAX_PROMPT_LENGTH, wordsFor } from "@/lib/script/rules"

type Props = {
  /** False where the deployment has no model to write with. */
  modelReady: boolean
  /** False where the deployment cannot search the library: scripts are then written without passages. */
  libraryReady: boolean
  /** A request to begin with: "try again" on a script that failed brings its own. */
  initialPrompt?: string
  initialDuration?: number
}

/* Where a script is asked for: what it is about, and how long it should
   take to say. The length is a slider over a few fixed stops, each shown
   with the number of words it comes to, since that is what the model is
   held to.

   Once asked, the page shows the run as it happens: the words the agent
   searches the library for, how many passages came back, and then the
   script as it is written. When it is done the creator is taken to the
   script's own page, where it can be edited and its sources read. */
export function GenerateForm({ modelReady, libraryReady, initialPrompt = "", initialDuration }: Props) {
  const router = useRouter()
  const [prompt, setPrompt] = useState(initialPrompt)
  const [duration, setDuration] = useState(initialDuration && isDuration(initialDuration) ? initialDuration : DEFAULT_DURATION)
  const { run, start } = useGenerate()

  const busy = run.phase !== "idle" && run.phase !== "failed"
  const scriptId = run.phase === "done" || run.phase === "lost" ? run.id : null
  useEffect(() => {
    if (scriptId) router.push(`/studio/script/${scriptId}`)
  }, [router, scriptId])

  const asked = prompt.trim()
  const canAsk = modelReady && !busy && asked.length > 0 && asked.length <= MAX_PROMPT_LENGTH

  return (
    <div className="flex flex-col gap-8">
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          if (canAsk) void start({ prompt: asked, durationSeconds: duration })
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="script-prompt">What is the script about?</FieldLabel>
            <Textarea
              id="script-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="A reflection on patience, for the moment someone is rude to you"
              rows={4}
              maxLength={MAX_PROMPT_LENGTH}
              disabled={busy}
              aria-describedby="script-prompt-help"
              className="min-h-24"
            />
            <FieldDescription id="script-prompt-help">
              Say the topic, and anything else that matters: who it is for, the tradition, the tone. Write in the language you want the
              script in.
            </FieldDescription>
          </Field>

          <Field>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <FieldLabel id="script-length-label">Length</FieldLabel>
              <span className="text-sm tabular-nums" aria-live="polite">
                {durationLabel(duration)}
                <span className="text-muted-foreground"> · about {wordsFor(duration).toLocaleString("en")} words</span>
              </span>
            </div>
            <Slider
              aria-labelledby="script-length-label"
              min={0}
              max={DURATIONS.length - 1}
              step={1}
              // One thumb: the slider draws a thumb for each value it is given, and two when given a bare number.
              value={[Math.max(0, DURATIONS.indexOf(duration as (typeof DURATIONS)[number]))]}
              onValueChange={(stops) => setDuration(DURATIONS[typeof stops === "number" ? stops : stops[0]] ?? DEFAULT_DURATION)}
              getAriaValueText={(_text, stop) => durationLabel(DURATIONS[stop] ?? DEFAULT_DURATION)}
              disabled={busy}
              className="py-2"
            />
            <div aria-hidden className="flex justify-between text-xs text-muted-foreground tabular-nums">
              <span>{durationLabel(DURATIONS[0])}</span>
              <span>{durationLabel(DURATIONS[DURATIONS.length - 1])}</span>
            </div>
          </Field>
        </FieldGroup>

        {!modelReady ? (
          <Alert>
            <WarningCircleIcon />
            <AlertTitle>Scripts cannot be written here yet</AlertTitle>
            <AlertDescription>This deployment has no AI model set up. Nothing is wrong with your account.</AlertDescription>
          </Alert>
        ) : !libraryReady ? (
          <Alert>
            <BooksIcon />
            <AlertTitle>The library is not connected here</AlertTitle>
            <AlertDescription>Scripts are written without passages from the texts until it is.</AlertDescription>
          </Alert>
        ) : null}

        {run.phase === "failed" ? (
          <Alert variant="destructive" role="alert">
            <WarningCircleIcon />
            <AlertTitle>The script was not written</AlertTitle>
            <AlertDescription>{run.message}</AlertDescription>
          </Alert>
        ) : null}

        <div>
          <Button type="submit" disabled={!canAsk}>
            {busy ? <Spinner data-icon="inline-start" /> : <PenNibIcon data-icon="inline-start" />}
            Write the script
          </Button>
        </div>
      </form>

      {busy ? <Progress run={run} /> : null}
    </div>
  )
}

/** The run so far: what the agent is doing, and under it the script as it arrives. */
function Progress({ run }: { run: Exclude<Run, { phase: "idle" | "failed" }> }) {
  const found = run.found === null ? null : `${run.found} ${run.found === 1 ? "passage" : "passages"} found in the library`
  return (
    <section aria-label="The script being written" className="flex flex-col gap-4 border-t pt-6">
      <div role="status" className="flex flex-col gap-1 text-sm">
        <p className="flex items-center gap-2 font-medium">
          {run.phase === "searching" ? <MagnifyingGlassIcon aria-hidden className="size-4" /> : <Spinner className="size-4" />}
          {run.phase === "starting"
            ? "Reading your request"
            : run.phase === "searching"
              ? "Searching the library"
              : run.phase === "writing"
                ? "Writing"
                : "Opening the script"}
        </p>
        {run.phase === "searching" && run.queries.length > 0 ? (
          <p className="text-muted-foreground">Looking for: {run.queries.join(" · ")}</p>
        ) : found ? (
          <p className="text-muted-foreground">{found}</p>
        ) : null}
      </div>
      {/* Not read out as it grows: a screen reader would start the script over with every word. */}
      {run.text ? <ScriptText body={run.text} className="max-w-prose" /> : null}
    </section>
  )
}
