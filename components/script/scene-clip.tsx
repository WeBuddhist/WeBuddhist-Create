"use client"

import type { ReactNode } from "react"
import { useMutation } from "@tanstack/react-query"
import { useTranslations } from "next-intl"

import { ArrowClockwiseIcon, DownloadSimpleIcon, MicrophoneIcon, TrashIcon, WarningCircleIcon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { unwrap } from "@/components/publish/unwrap"
import { SceneHeard } from "@/components/script/scenes"
import { SoundPlayer } from "@/components/script/sound-player"
import { removeClipAction } from "@/app/[locale]/studio/script/actions"
import type { ScriptView } from "@/lib/scripts"
import type { Scene } from "@/lib/script/rules"
import type { ClipView } from "@/lib/voice"

/* What is heard in a scene: its side of the storyboard's card
   (storyboard-column.tsx). The clip, to play and to save, over the words
   it reads and the audio note; then the way to record the scene and the
   earlier clips, since recording again adds a clip and keeps the ones
   before it. A clip recorded for words that have since been changed is
   marked as such. */

/** The clip a scene plays: the one being recorded, else the newest recorded, else the newest failure. */
export const currentClip = (clips: ClipView[]): ClipView | null =>
  clips.find((clip) => clip.status === "recording") ?? clips.find((clip) => clip.status === "recorded") ?? clips[0] ?? null

/** Whether one of a scene's clips is of the words it has now. */
export const voiced = (clips: ClipView[]) => clips.some((clip) => clip.status === "recorded" && !clip.stale && clip.sound !== null)

export function SceneClip({
  script,
  scene,
  clips,
  recordable,
  asking,
  onRecord,
  onError,
}: {
  script: ScriptView
  scene: Scene
  /** Every clip ever recorded for the scene, newest first. */
  clips: ClipView[]
  recordable: boolean
  /** Whether the recording of this scene has been asked for and not yet answered. */
  asking: boolean
  onRecord: () => void
  onError: (message: string | null) => void
}) {
  const t = useTranslations("script.sceneClip")
  const clip = currentClip(clips)
  const busy = asking || clip?.status === "recording"
  const earlier = clips.filter((other) => other !== clip && other.status === "recorded" && other.sound?.url)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {clip?.status === "recorded" ? <Player scriptId={script.id} clip={clip} label={t("label", { scene: scene.index })} /> : null}
      {clip?.status === "recorded" && clip.stale ? (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          <span>{t("stale", { words: shortened(clip.narration) })}</span>
        </p>
      ) : null}
      {clip?.status === "failed" && clip.errorMessage ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          <span>{clip.errorMessage}</span>
        </p>
      ) : null}

      <SceneHeard scene={scene} body={script.body} />

      {script.mine && (recordable || (clip && clip.status !== "recording")) ? (
        <div className="flex flex-wrap gap-2">
          {recordable ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={onRecord}>
              {busy ? (
                <Spinner data-icon="inline-start" />
              ) : clip?.status === "recorded" ? (
                <ArrowClockwiseIcon data-icon="inline-start" />
              ) : (
                <MicrophoneIcon data-icon="inline-start" />
              )}
              {clip?.status === "recorded" ? (clip.stale ? t("recordNew") : t("recordAgain")) : t("record")}
            </Button>
          ) : null}
          {clip && clip.status !== "recording" ? <RemoveClip scriptId={script.id} clip={clip} onError={onError} disabled={busy} /> : null}
        </div>
      ) : null}

      {earlier.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{t("earlier", { count: earlier.length })}</summary>
          <ul className="mt-2 flex flex-col gap-4">
            {earlier.map((other, index) => (
              <li key={other.id}>
                <Player scriptId={script.id} clip={other} label={t("earlierLabel", { number: index + 1, scene: scene.index })}>
                  {script.mine ? <RemoveClip scriptId={script.id} clip={other} onError={onError} /> : null}
                </Player>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}

/** The clips of scenes the script no longer has, kept until their owner removes them. */
export function GoneClips({
  script,
  clips,
  onError,
}: {
  script: ScriptView
  clips: ClipView[]
  onError: (message: string | null) => void
}) {
  const t = useTranslations("script.sceneClip")
  if (clips.length === 0) return null
  return (
    <section aria-labelledby="gone-clips-heading" className="flex flex-col gap-2 border-t pt-4 text-sm">
      <h3 id="gone-clips-heading" className="font-heading font-medium">
        {t("gone.title")}
      </h3>
      <p className="text-xs text-pretty text-muted-foreground">{t("gone.body")}</p>
      <ul className="grid gap-4 sm:grid-cols-2">
        {clips.map((clip) => (
          <li key={clip.id} className="flex min-w-0 flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t("gone.scene", { scene: clip.sceneIndex })}</span>
            <Player scriptId={script.id} clip={clip} label={t("gone.label", { scene: clip.sceneIndex })}>
              {script.mine ? <RemoveClip scriptId={script.id} clip={clip} onError={onError} /> : null}
            </Player>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The first words of a clip's narration, enough to tell it apart. */
const shortened = (text: string) => (text.length > 90 ? `${text.slice(0, 90).trimEnd()}…` : text)

/** A clip's sound, played here or saved: a signed link to the creator's own bucket, good for an hour. What else can be done with it goes last in the line under it. */
function Player({ scriptId, clip, label, children }: { scriptId: string; clip: ClipView; label: string; children?: ReactNode }) {
  const t = useTranslations("script.sceneClip")
  if (!clip.sound?.url) return null
  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      <SoundPlayer
        url={clip.sound.url}
        levelsUrl={`/api/scripts/${scriptId}/voice/${clip.id}/levels`}
        durationMs={clip.durationMs}
        label={label}
      />
      <div className="flex min-h-7 flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
        <span>{t("readBy", { voice: clip.voice })}</span>
        <a
          href={clip.sound.url}
          download={clip.sound.filename}
          className="inline-flex min-h-6 items-center gap-1 underline-offset-4 hover:text-foreground hover:underline"
        >
          <DownloadSimpleIcon className="size-3.5" /> {t("save")}
        </a>
        {children}
      </div>
    </div>
  )
}

export function ClipStatus({ clip }: { clip: ClipView | null }) {
  const t = useTranslations("script.sceneClip")
  switch (clip?.status) {
    case "recording":
      return (
        <Badge variant="secondary" className="font-normal">
          <Spinner className="size-3" /> {t("status.recording")}
        </Badge>
      )
    case "recorded":
      return (
        <Badge variant={clip.stale ? "outline" : "secondary"} className="font-normal">
          {clip.stale ? t("status.stale") : t("status.recorded")}
        </Badge>
      )
    case "failed":
      return (
        <Badge variant="destructive" className="font-normal">
          {t("status.failed")}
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
  const t = useTranslations("script.sceneClip")
  const actions = useTranslations("common.actions")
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
      aria-label={t("removeLabel", { scene: clip.sceneIndex })}
    >
      {remove.isPending ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
      {actions("remove")}
    </Button>
  )
}
