"use client"

import { useMutation } from "@tanstack/react-query"
import { useTranslations } from "next-intl"

import { ArrowClockwiseIcon, PaintBrushIcon, TrashIcon, WarningCircleIcon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { unwrap } from "@/components/publish/unwrap"
import { SceneSeen } from "@/components/script/scenes"
import { removeFrameAction } from "@/app/[locale]/studio/script/actions"
import type { FrameView } from "@/lib/frames"
import type { ScriptView } from "@/lib/scripts"
import type { Scene } from "@/lib/script/rules"

/* What is seen in a scene: its side of the storyboard's card
   (storyboard-column.tsx). The frame, over the visual direction it is
   drawn from and the on-screen text; then the way to draw the scene, the
   prompt and the earlier frames, since drawing again adds a frame and
   keeps the ones before it. A frame drawn for a visual direction that has
   since been changed is marked as such. */

/** The frame a scene shows: the one being drawn, else the newest drawn, else the newest failure. */
export const currentFrame = (frames: FrameView[]): FrameView | null =>
  frames.find((frame) => frame.status === "drawing") ?? frames.find((frame) => frame.status === "drawn") ?? frames[0] ?? null

/** Whether one of a scene's frames is drawn for the direction it has now. */
export const pictured = (frames: FrameView[]) => frames.some((frame) => frame.status === "drawn" && !frame.stale && frame.picture !== null)

export function SceneFrame({
  script,
  scene,
  frames,
  drawable,
  asking,
  onDraw,
  onError,
}: {
  script: ScriptView
  scene: Scene
  /** Every frame ever drawn for the scene, newest first. */
  frames: FrameView[]
  drawable: boolean
  /** Whether the drawing of this scene has been asked for and not yet answered. */
  asking: boolean
  onDraw: () => void
  onError: (message: string | null) => void
}) {
  const t = useTranslations("script.sceneFrame")
  const frame = currentFrame(frames)
  const busy = asking || frame?.status === "drawing"
  const earlier = frames.filter((other) => other !== frame && other.status === "drawn" && other.picture?.url)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {frame?.status === "drawn" && frame.picture?.url ? <Picture frame={frame} label={t("alt", { scene: scene.index })} /> : null}
      {frame?.status === "drawn" && frame.stale ? (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          <span>{t("stale", { cue: frame.cue })}</span>
        </p>
      ) : null}
      {frame?.status === "failed" && frame.errorMessage ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          <span>{frame.errorMessage}</span>
        </p>
      ) : null}

      <SceneSeen scene={scene} />

      {script.mine && (drawable || (frame && frame.status !== "drawing")) ? (
        <div className="flex flex-wrap gap-2">
          {drawable ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={onDraw}>
              {busy ? (
                <Spinner data-icon="inline-start" />
              ) : frame?.status === "drawn" ? (
                <ArrowClockwiseIcon data-icon="inline-start" />
              ) : (
                <PaintBrushIcon data-icon="inline-start" />
              )}
              {frame?.status === "drawn" ? (frame.stale ? t("redraw") : t("drawAgain")) : t("draw")}
            </Button>
          ) : null}
          {frame && frame.status !== "drawing" ? (
            <RemoveFrame scriptId={script.id} frame={frame} onError={onError} disabled={busy} />
          ) : null}
        </div>
      ) : null}

      {frame?.prompt && frame.status === "drawn" ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{t("prompt")}</summary>
          <p className="mt-2 text-pretty break-words whitespace-pre-line">{frame.prompt}</p>
        </details>
      ) : null}
      {earlier.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{t("earlier", { count: earlier.length })}</summary>
          <ul className="mt-2 grid grid-cols-3 gap-2">
            {earlier.map((other, index) => (
              <li key={other.id} className="flex min-w-0 flex-col items-start gap-1">
                <Picture frame={other} label={t("earlierAlt", { number: index + 1, scene: scene.index })} />
                {script.mine ? <RemoveFrame scriptId={script.id} frame={other} onError={onError} /> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}

/** The frames of scenes the script no longer has, kept until their owner removes them. */
export function GoneFrames({
  script,
  frames,
  onError,
}: {
  script: ScriptView
  frames: FrameView[]
  onError: (message: string | null) => void
}) {
  const t = useTranslations("script.sceneFrame")
  if (frames.length === 0) return null
  return (
    <section aria-labelledby="gone-frames-heading" className="flex flex-col gap-2 border-t pt-4 text-sm">
      <h3 id="gone-frames-heading" className="font-heading font-medium">
        {t("gone.title")}
      </h3>
      <p className="text-xs text-pretty text-muted-foreground">{t("gone.body")}</p>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {frames.map((frame) => (
          <li key={frame.id} className="flex min-w-0 flex-col items-start gap-1">
            <Picture frame={frame} label={t("gone.alt", { scene: frame.sceneIndex })} />
            <span className="text-xs text-muted-foreground">{t("gone.scene", { scene: frame.sceneIndex })}</span>
            {script.mine ? <RemoveFrame scriptId={script.id} frame={frame} onError={onError} /> : null}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A frame's picture. A tall one is held to a height, so that its card can be seen whole. */
function Picture({ frame, label }: { frame: FrameView; label: string }) {
  if (!frame.picture?.url) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a signed link to the creator's own bucket, good for an hour.
    <img
      src={frame.picture.url}
      alt={label}
      width={frame.picture.width ?? undefined}
      height={frame.picture.height ?? undefined}
      className="max-h-128 w-full rounded-md bg-muted object-contain outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
    />
  )
}

export function FrameStatus({ frame }: { frame: FrameView | null }) {
  const t = useTranslations("script.sceneFrame")
  switch (frame?.status) {
    case "drawing":
      return (
        <Badge variant="secondary" className="font-normal">
          <Spinner className="size-3" /> {t("status.drawing")}
        </Badge>
      )
    case "drawn":
      return (
        <Badge variant={frame.stale ? "outline" : "secondary"} className="font-normal">
          {frame.stale ? t("status.stale") : t("status.drawn")}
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

function RemoveFrame({
  scriptId,
  frame,
  onError,
  disabled,
}: {
  scriptId: string
  frame: FrameView
  onError: (message: string | null) => void
  disabled?: boolean
}) {
  const t = useTranslations("script.sceneFrame")
  const actions = useTranslations("common.actions")
  const remove = useMutation({
    mutationFn: () => unwrap(removeFrameAction(scriptId, frame.id)),
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={disabled || remove.isPending}
      onClick={() => remove.mutate()}
      aria-label={t("removeLabel", { scene: frame.sceneIndex })}
    >
      {remove.isPending ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
      {actions("remove")}
    </Button>
  )
}
