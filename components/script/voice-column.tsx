"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import { ArrowClockwiseIcon, DownloadSimpleIcon, MicrophoneIcon, TrashIcon, WarningCircleIcon } from "@phosphor-icons/react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { unwrap } from "@/components/publish/unwrap"
import { SceneTimes } from "@/components/script/scenes"
import { chooseVoiceAction, removeClipAction } from "@/app/studio/script/actions"
import type { ScriptView } from "@/lib/scripts"
import { scenes as scenesOf, timeLabel, VOICES, type Scene, type Voice } from "@/lib/script/rules"
import type { ClipView } from "@/lib/voice"

/* The Voice column of the board: the story read aloud, one clip per scene,
   in a voice chosen for the whole story. A scene is recorded one at a time
   or all at once ("Record all scenes", or "Record the missing" once some
   have clips); recording again adds a clip and keeps the earlier ones. Each
   clip plays here and can be saved. A clip recorded for words that have
   since been changed is marked as such, and a clip of a scene that is no
   longer in the script is listed apart. Once every scene has a clip for
   the words it has now, the storyboard and the players here take their
   times from the recordings instead of the word count. */

type Props = {
  script: ScriptView
  /** Whether this deployment can record a voice-over. */
  speaking: boolean
  /** How long each scene's recording plays, where it has one (measuredDurations). */
  durations: (number | null)[]
  onError: (message: string | null) => void
}

/** A scene with every clip ever recorded for it, newest first. */
type SceneClips = { scene: Scene; clips: ClipView[] }

const byScene = (script: ScriptView, durations: (number | null)[]): SceneClips[] =>
  scenesOf(script.body, durations).map((scene) => ({ scene, clips: script.audio.filter((clip) => clip.sceneIndex === scene.index) }))

/** The clip a scene plays: the one being recorded, else the newest recorded, else the newest failure. */
const current = (clips: ClipView[]): ClipView | null =>
  clips.find((clip) => clip.status === "recording") ?? clips.find((clip) => clip.status === "recorded") ?? clips[0] ?? null

/** Whether a scene has a clip of the words it has now. */
const voiced = ({ clips }: SceneClips) => clips.some((clip) => clip.status === "recorded" && !clip.stale && clip.sound !== null)

/** Where the voice-over stands, for the column's heading. */
export function voiceState(script: ScriptView): { label: string; variant: "outline" | "secondary" | "destructive" } {
  if (script.audio.some((clip) => clip.status === "recording")) return { label: "Recording", variant: "secondary" }
  if (script.audio.length === 0) return { label: "Not yet", variant: "outline" }
  const list = byScene(script, [])
  if (list.length > 0 && list.every(voiced)) return { label: "Recorded", variant: "secondary" }
  return { label: "Partly recorded", variant: "outline" }
}

async function post(url: string, body?: unknown): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.ok) return
  const answer = (await response.json().catch(() => null)) as { message?: string } | null
  throw new Error(
    answer?.message ??
      (response.status === 503 ? "The voice-over cannot be recorded on this deployment." : "That did not work. Try again."),
  )
}

export function VoiceColumn({ script, speaking, durations, onError }: Props) {
  const router = useRouter()
  const list = byScene(script, durations)
  const recordable = script.mine && speaking
  const [asked, setAsked] = useState<number[]>([])

  const record = useMutation({
    mutationFn: (sceneIndexes: number[] | null) =>
      post(`/api/scripts/${script.id}/voice`, sceneIndexes === null ? undefined : { scenes: sceneIndexes }),
    onMutate: (sceneIndexes) => {
      onError(null)
      setAsked(sceneIndexes ?? list.map(({ scene }) => scene.index))
    },
    onSettled: () => setAsked([]),
    onSuccess: () => router.refresh(),
    onError: (failure) => onError(failure.message),
  })

  const anyRecording = script.audio.some((clip) => clip.status === "recording")
  const missing = list
    .filter((entry) => !voiced(entry) && !entry.clips.some((clip) => clip.status === "recording"))
    .map(({ scene }) => scene.index)
  const gone = script.audio.filter((clip) => clip.sceneIndex > list.length)
  const measured = list.length > 0 && list.every(({ scene }) => scene.measured)

  return (
    <div className="flex flex-col gap-4">
      {list.length === 0 ? <p className="text-sm text-muted-foreground">This script has no scenes yet.</p> : null}

      {script.mine && !speaking ? (
        <p className="text-sm text-pretty text-muted-foreground">The voice-over cannot be recorded on this deployment.</p>
      ) : null}

      {recordable && list.length > 0 ? <VoiceChoice script={script} disabled={anyRecording || record.isPending} onError={onError} /> : null}

      {recordable && missing.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={script.audio.length === 0 ? "default" : "outline"}
            disabled={record.isPending || anyRecording}
            onClick={() => record.mutate(script.audio.length === 0 ? null : missing)}
          >
            {record.isPending && asked.length > 1 ? <Spinner data-icon="inline-start" /> : <MicrophoneIcon data-icon="inline-start" />}
            {script.audio.length === 0
              ? "Record all scenes"
              : missing.length === 1
                ? "Record the missing scene"
                : `Record the ${missing.length} missing scenes`}
          </Button>
        </div>
      ) : null}

      {measured ? (
        <p className="text-xs text-pretty text-muted-foreground">
          Every scene is recorded, so the times on this page are those of the voice-over itself.
        </p>
      ) : null}

      <ol className="flex flex-col gap-4">
        {list.map((entry) => (
          <SceneCard
            key={entry.scene.index}
            script={script}
            entry={entry}
            recordable={recordable}
            asking={asked.includes(entry.scene.index) && record.isPending}
            onRecord={() => record.mutate([entry.scene.index])}
            onError={onError}
          />
        ))}
      </ol>

      {gone.length > 0 ? (
        <section aria-labelledby="gone-clips-heading" className="flex flex-col gap-2 border-t pt-4 text-sm">
          <h3 id="gone-clips-heading" className="font-heading font-medium">
            Clips of scenes no longer in the script
          </h3>
          <p className="text-xs text-pretty text-muted-foreground">
            The script has fewer scenes than when these were recorded. They are kept until you remove them.
          </p>
          <ul className="flex flex-col gap-2">
            {gone.map((clip) => (
              <li key={clip.id} className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">Scene {clip.sceneIndex}, as it was</span>
                <Player clip={clip} label={`Clip of scene ${clip.sceneIndex}, as it was`} />
                {script.mine ? <RemoveClip scriptId={script.id} clip={clip} onError={onError} /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

/* The voice the story is read in, for the clips recorded from now on.
   Clips already recorded keep the voice they were read in. */
function VoiceChoice({ script, disabled, onError }: { script: ScriptView; disabled: boolean; onError: (message: string | null) => void }) {
  const choose = useMutation({
    mutationFn: (voice: Voice) => unwrap(chooseVoiceAction(script.id, voice)),
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
  const id = `voice-${script.id}`
  return (
    <Field>
      <FieldLabel htmlFor={id}>Voice</FieldLabel>
      <Select value={script.voice} onValueChange={(value) => choose.mutate(value as Voice)} disabled={disabled || choose.isPending}>
        <SelectTrigger id={id} className="w-full sm:w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {VOICES.map((voice) => (
              <SelectItem key={voice.key} value={voice.key}>
                {voice.label}
                <span className="text-muted-foreground"> · {voice.note}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <FieldDescription>The story is read in this voice from now on. Clips already recorded keep theirs.</FieldDescription>
    </Field>
  )
}

function SceneCard({
  script,
  entry,
  recordable,
  asking,
  onRecord,
  onError,
}: {
  script: ScriptView
  entry: SceneClips
  recordable: boolean
  /** Whether the recording of this scene has been asked for and not yet answered. */
  asking: boolean
  onRecord: () => void
  onError: (message: string | null) => void
}) {
  const { scene, clips } = entry
  const clip = current(clips)
  const busy = asking || clip?.status === "recording"
  const earlier = clips.filter((other) => other !== clip && other.status === "recorded" && other.sound?.url)
  const headingId = `clip-scene-${scene.index}`

  return (
    <li aria-labelledby={headingId} className="flex flex-col gap-3 border p-4 text-sm">
      <header className="flex flex-wrap items-center gap-2">
        <h3 id={headingId} className="font-heading font-medium text-primary tabular-nums">
          Scene {scene.index}
        </h3>
        <SceneTimes scene={scene} className="text-muted-foreground tabular-nums" />
        <ClipStatus clip={clip} />
      </header>

      {clip?.status === "recorded" ? <Player clip={clip} label={`Clip of scene ${scene.index}`} /> : null}
      {clip?.status === "recorded" && clip.stale ? (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          <span>Recorded for earlier words: &ldquo;{shortened(clip.narration)}&rdquo;</span>
        </p>
      ) : null}
      {clip?.status === "failed" && clip.errorMessage ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          <span>{clip.errorMessage}</span>
        </p>
      ) : null}

      {earlier.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{earlier.length === 1 ? "One earlier clip" : `${earlier.length} earlier clips`}</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {earlier.map((other, index) => (
              <li key={other.id} className="flex flex-col gap-1">
                <Player clip={other} label={`Earlier clip ${index + 1} of scene ${scene.index}`} />
                {script.mine ? <RemoveClip scriptId={script.id} clip={other} onError={onError} /> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {script.mine && (recordable || (clip && clip.status !== "recording")) ? (
        <div className="flex flex-wrap gap-2">
          {recordable ? (
            <Button
              size="sm"
              variant={clip?.status === "recorded" && !clip.stale ? "outline" : "default"}
              disabled={busy}
              onClick={onRecord}
            >
              {busy ? (
                <Spinner data-icon="inline-start" />
              ) : clip?.status === "recorded" ? (
                <ArrowClockwiseIcon data-icon="inline-start" />
              ) : (
                <MicrophoneIcon data-icon="inline-start" />
              )}
              {clip?.status === "recorded" ? (clip.stale ? "Record the new words" : "Record again") : "Record the scene"}
            </Button>
          ) : null}
          {clip && clip.status !== "recording" ? <RemoveClip scriptId={script.id} clip={clip} onError={onError} disabled={busy} /> : null}
        </div>
      ) : null}
    </li>
  )
}

/** The first words of a clip's narration, enough to tell it apart. */
const shortened = (text: string) => (text.length > 90 ? `${text.slice(0, 90).trimEnd()}…` : text)

/** A clip's sound, played here or saved: a signed link to the creator's own bucket, good for an hour. */
function Player({ clip, label }: { clip: ClipView; label: string }) {
  if (!clip.sound?.url) return null
  return (
    <div className="flex flex-col gap-1.5">
      <audio controls preload="none" src={clip.sound.url} aria-label={label} className="w-full" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
        {clip.durationMs ? <span>{timeLabel(clip.durationMs / 1000)}</span> : null}
        <span>Read by {clip.voice}</span>
        <a href={clip.sound.url} download={clip.sound.filename} className="underline underline-offset-4 hover:text-foreground">
          <DownloadSimpleIcon className="inline size-3.5 align-text-bottom" /> Save the sound
        </a>
      </div>
    </div>
  )
}

function ClipStatus({ clip }: { clip: ClipView | null }) {
  switch (clip?.status) {
    case "recording":
      return (
        <Badge variant="secondary" className="font-normal">
          <Spinner className="size-3" /> Being recorded
        </Badge>
      )
    case "recorded":
      return (
        <Badge variant={clip.stale ? "outline" : "secondary"} className="font-normal">
          {clip.stale ? "Recorded for earlier words" : "Recorded"}
        </Badge>
      )
    case "failed":
      return (
        <Badge variant="destructive" className="font-normal">
          Not recorded
        </Badge>
      )
    default:
      return null
  }
}

function RemoveClip({
  scriptId,
  clip,
  onError,
  disabled,
}: {
  scriptId: string
  clip: ClipView
  onError: (message: string | null) => void
  disabled?: boolean
}) {
  const remove = useMutation({
    mutationFn: () => unwrap(removeClipAction(scriptId, clip.id)),
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={disabled || remove.isPending}
      onClick={() => remove.mutate()}
      aria-label={`Remove the clip of scene ${clip.sceneIndex}`}
    >
      {remove.isPending ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
      Remove
    </Button>
  )
}
