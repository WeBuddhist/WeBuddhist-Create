"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import { ArrowClockwiseIcon, FilmStripIcon, PaintBrushIcon, TableIcon, TrashIcon, WarningCircleIcon } from "@phosphor-icons/react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { unwrap } from "@/components/publish/unwrap"
import { SceneSections, SceneSummary, SceneTimes } from "@/components/script/scenes"
import { removeFrameAction } from "@/app/studio/script/actions"
import type { FrameView } from "@/lib/frames"
import type { ScriptView } from "@/lib/scripts"
import { scenes as scenesOf, scenesAsText, type Scene } from "@/lib/script/rules"

/* The Storyboard column of the board: one card per scene of the script,
   with its frame (the newest picture drawn for it), when it begins and
   ends, and the scene's three sections under the picture; under the cards,
   how many scenes there are and where their times come from. This is the
   view a creator checks before taking the script to a video tool, and the
   shape such a tool will read. The frames are
   drawn in the approved look, with the sheets of the cast in the scene
   beside the prompt; so nothing can be drawn before the look is
   approved. A scene is drawn one at a time or all at once ("Draw all
   scenes", or "Draw the missing" once some have frames); drawing again
   adds a frame and keeps the earlier ones. A frame drawn for a visual
   direction that has since been changed is marked as such, and a frame
   of a scene that is no longer in the script is listed apart. While any
   of the cast has no sheet, a warning above the cards says the frames
   will not keep them the same, and to draw the sheets first. "Copy the
   storyboard" puts the scenes table on the clipboard with a link to each
   picture and, where there is one, each clip of the voice-over, for a
   spreadsheet or a video tool. */

type Props = {
  script: ScriptView
  /** Whether this deployment can draw pictures. */
  drawing: boolean
  /** How long each scene's recording plays, where it has one (measuredDurations), for the times on the cards. */
  durations?: (number | null)[]
  onError: (message: string | null) => void
}

/** A scene with every frame ever drawn for it, newest first. */
type SceneFrames = { scene: Scene; frames: FrameView[] }

const byScene = (script: ScriptView, durations?: (number | null)[]): SceneFrames[] =>
  scenesOf(script.body, durations).map((scene) => ({ scene, frames: script.frames.filter((frame) => frame.sceneIndex === scene.index) }))

/** The frame a scene shows: the one being drawn, else the newest drawn, else the newest failure. */
const current = (frames: FrameView[]): FrameView | null =>
  frames.find((frame) => frame.status === "drawing") ?? frames.find((frame) => frame.status === "drawn") ?? frames[0] ?? null

/** Names as a list is read out: "Pema", "Pema and Gen-la", "Pema, Gen-la and the tree". */
const named = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`)

/** Whether a scene has a picture drawn for the direction it has now. */
const pictured = ({ frames }: SceneFrames) => frames.some((frame) => frame.status === "drawn" && !frame.stale && frame.picture !== null)

/** Where the storyboard stands, for the column's heading. */
export function storyboardState(script: ScriptView): { label: string; variant: "outline" | "secondary" | "destructive" } {
  if (script.frames.some((frame) => frame.status === "drawing")) return { label: "Drawing", variant: "secondary" }
  if (script.frames.length === 0) return { label: "Not yet", variant: "outline" }
  const list = byScene(script)
  if (list.length > 0 && list.every(pictured)) return { label: "Drawn", variant: "secondary" }
  return { label: "Partly drawn", variant: "outline" }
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
    answer?.message ?? (response.status === 503 ? "Pictures cannot be made on this deployment." : "That did not work. Try again."),
  )
}

export function StoryboardColumn({ script, drawing, durations, onError }: Props) {
  const router = useRouter()
  const list = byScene(script, durations)
  const approved = script.look.approvedAt !== null
  const drawable = script.mine && approved && drawing
  const [asked, setAsked] = useState<number[]>([])

  const draw = useMutation({
    mutationFn: (sceneIndexes: number[] | null) =>
      post(`/api/scripts/${script.id}/frames`, sceneIndexes === null ? undefined : { scenes: sceneIndexes }),
    onMutate: (sceneIndexes) => {
      onError(null)
      setAsked(sceneIndexes ?? list.map(({ scene }) => scene.index))
    },
    onSettled: () => setAsked([]),
    onSuccess: () => router.refresh(),
    onError: (failure) => onError(failure.message),
  })

  const anyDrawing = script.frames.some((frame) => frame.status === "drawing")
  const missing = list
    .filter((entry) => !pictured(entry) && !entry.frames.some((frame) => frame.status === "drawing"))
    .map(({ scene }) => scene.index)
  const anyPicture = script.frames.some((frame) => frame.picture?.url)
  const gone = script.frames.filter((frame) => frame.sceneIndex > list.length)
  // The cast the frames would be drawn without: the model has only words for them, and draws each of them anew every time.
  const unsheeted = script.look.characters.filter((member) => member.sheet === null).map((member) => member.name)

  return (
    <div className="flex flex-col gap-4">
      {list.length === 0 ? <p className="text-sm text-muted-foreground">This script has no scenes yet.</p> : null}

      {script.mine && !approved && list.length > 0 ? (
        <p className="text-sm text-pretty text-muted-foreground">
          The frames are drawn in the look, with the cast&apos;s sheets beside each prompt. Approve the look first.
        </p>
      ) : null}
      {script.mine && approved && !drawing ? (
        <p className="text-sm text-pretty text-muted-foreground">Pictures cannot be drawn on this deployment.</p>
      ) : null}

      {drawable && list.length > 0 && unsheeted.length > 0 ? (
        <Alert variant="warning">
          <WarningCircleIcon />
          <AlertTitle>The cast will not look the same from scene to scene</AlertTitle>
          <AlertDescription>
            {named(unsheeted)} {unsheeted.length === 1 ? "has" : "have"} no design sheet yet, so each frame draws them afresh from words
            alone. Draw the sheets under Characters first, then draw the frames.
            {anyPicture ? " A frame already drawn stays as it is: draw it again once the sheets are there." : ""}
          </AlertDescription>
        </Alert>
      ) : null}

      {drawable || anyPicture ? (
        <div className="flex flex-wrap gap-2">
          {drawable && missing.length > 0 ? (
            <Button
              size="sm"
              variant={script.frames.length === 0 ? "default" : "outline"}
              disabled={draw.isPending || anyDrawing}
              onClick={() => draw.mutate(script.frames.length === 0 ? null : missing)}
            >
              {draw.isPending && asked.length > 1 ? <Spinner data-icon="inline-start" /> : <FilmStripIcon data-icon="inline-start" />}
              {script.frames.length === 0
                ? "Draw all scenes"
                : missing.length === 1
                  ? "Draw the missing scene"
                  : `Draw the ${missing.length} missing scenes`}
            </Button>
          ) : null}
          {anyPicture ? (
            <Button size="sm" variant="ghost" onClick={() => copyStoryboard(script, durations)}>
              <TableIcon data-icon="inline-start" />
              Copy the storyboard
            </Button>
          ) : null}
        </div>
      ) : null}

      <ol className="flex flex-col gap-4">
        {list.map((entry) => (
          <SceneCard
            key={entry.scene.index}
            script={script}
            entry={entry}
            drawable={drawable}
            asking={asked.includes(entry.scene.index) && draw.isPending}
            onDraw={() => draw.mutate([entry.scene.index])}
            onError={onError}
          />
        ))}
      </ol>

      <SceneSummary scenes={list.map(({ scene }) => scene)} />

      {gone.length > 0 ? (
        <section aria-labelledby="gone-frames-heading" className="flex flex-col gap-2 border-t pt-4 text-sm">
          <h3 id="gone-frames-heading" className="font-heading font-medium">
            Frames of scenes no longer in the script
          </h3>
          <p className="text-xs text-pretty text-muted-foreground">
            The script has fewer scenes than when these were drawn. They are kept until you remove them.
          </p>
          <ul className="grid grid-cols-2 gap-2">
            {gone.map((frame) => (
              <li key={frame.id} className="flex flex-col gap-1">
                <Picture frame={frame} label={`Scene ${frame.sceneIndex}, as it was`} />
                <span className="text-xs text-muted-foreground">Scene {frame.sceneIndex}</span>
                {script.mine ? <RemoveFrame scriptId={script.id} frame={frame} onError={onError} /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function SceneCard({
  script,
  entry,
  drawable,
  asking,
  onDraw,
  onError,
}: {
  script: ScriptView
  entry: SceneFrames
  drawable: boolean
  /** Whether the drawing of this scene has been asked for and not yet answered. */
  asking: boolean
  onDraw: () => void
  onError: (message: string | null) => void
}) {
  const { scene, frames } = entry
  const frame = current(frames)
  const busy = asking || frame?.status === "drawing"
  const earlier = frames.filter((other) => other !== frame && other.status === "drawn" && other.picture?.url)
  const headingId = `frame-scene-${scene.index}`

  return (
    <li aria-labelledby={headingId} className="flex flex-col gap-3 border p-4 text-sm">
      <header className="flex flex-wrap items-center gap-2">
        <h3 id={headingId} className="font-heading font-medium text-primary tabular-nums">
          Scene {scene.index}
        </h3>
        <SceneTimes scene={scene} className="text-muted-foreground tabular-nums" />
        <FrameStatus frame={frame} />
      </header>

      {frame?.status === "drawn" && frame.picture?.url ? <Picture frame={frame} label={`Frame of scene ${scene.index}`} /> : null}
      {frame?.status === "drawn" && frame.stale ? (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          <span>Drawn for an earlier visual direction: &ldquo;{frame.cue}&rdquo;</span>
        </p>
      ) : null}
      {frame?.status === "failed" && frame.errorMessage ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          <span>{frame.errorMessage}</span>
        </p>
      ) : null}

      <SceneSections scene={scene} body={script.body} />

      {frame?.prompt && frame.status === "drawn" ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">The prompt it was drawn from</summary>
          <p className="mt-2 text-pretty break-words whitespace-pre-line">{frame.prompt}</p>
        </details>
      ) : null}
      {earlier.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{earlier.length === 1 ? "One earlier frame" : `${earlier.length} earlier frames`}</summary>
          <ul className="mt-2 grid grid-cols-3 gap-2">
            {earlier.map((other, index) => (
              <li key={other.id} className="flex flex-col gap-1">
                <Picture frame={other} label={`Earlier frame ${index + 1} of scene ${scene.index}`} />
                {script.mine ? <RemoveFrame scriptId={script.id} frame={other} onError={onError} /> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {script.mine && (drawable || (frame && frame.status !== "drawing")) ? (
        <div className="flex flex-wrap gap-2">
          {drawable ? (
            <Button size="sm" variant={frame?.status === "drawn" && !frame.stale ? "outline" : "default"} disabled={busy} onClick={onDraw}>
              {busy ? (
                <Spinner data-icon="inline-start" />
              ) : frame?.status === "drawn" ? (
                <ArrowClockwiseIcon data-icon="inline-start" />
              ) : (
                <PaintBrushIcon data-icon="inline-start" />
              )}
              {frame?.status === "drawn" ? (frame.stale ? "Redraw" : "Draw again") : "Draw the frame"}
            </Button>
          ) : null}
          {frame && frame.status !== "drawing" ? (
            <RemoveFrame scriptId={script.id} frame={frame} onError={onError} disabled={busy} />
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

function Picture({ frame, label }: { frame: FrameView; label: string }) {
  if (!frame.picture?.url) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a signed link to the creator's own bucket, good for an hour.
    <img
      src={frame.picture.url}
      alt={label}
      width={frame.picture.width ?? undefined}
      height={frame.picture.height ?? undefined}
      className="w-full bg-muted object-contain outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
    />
  )
}

function FrameStatus({ frame }: { frame: FrameView | null }) {
  switch (frame?.status) {
    case "drawing":
      return (
        <Badge variant="secondary" className="font-normal">
          <Spinner className="size-3" /> Being drawn
        </Badge>
      )
    case "drawn":
      return (
        <Badge variant={frame.stale ? "outline" : "secondary"} className="font-normal">
          {frame.stale ? "Drawn for an earlier direction" : "Drawn"}
        </Badge>
      )
    case "failed":
      return (
        <Badge variant="destructive" className="font-normal">
          Not drawn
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
      aria-label={`Remove the frame of scene ${frame.sceneIndex}`}
    >
      {remove.isPending ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
      Remove
    </Button>
  )
}

/** The scenes as a table with a link to each scene's picture, and to its clip where it has one, for a spreadsheet or a video tool. */
async function copyStoryboard(script: ScriptView, durations?: (number | null)[]) {
  const list = byScene(script, durations)
  const pictures = list.map((entry) => entry.frames.find((frame) => frame.status === "drawn" && frame.picture?.url)?.picture?.url ?? null)
  const sounds = list.map(
    ({ scene }) =>
      script.audio.find((clip) => clip.sceneIndex === scene.index && clip.status === "recorded" && clip.sound?.url)?.sound?.url ?? null,
  )
  const anySound = sounds.some((url) => url !== null)
  try {
    await navigator.clipboard.writeText(
      scenesAsText(
        script.title,
        list.map(({ scene }) => scene),
        anySound ? { pictures, sounds } : { pictures },
      ),
    )
    toast.add({
      type: "success",
      title: "Copied",
      description: anySound
        ? "The storyboard is on your clipboard as a table: scene, start, end, visual, audio, text, words, a link to each picture and to each clip. The links work for an hour; save what you want to keep."
        : "The storyboard is on your clipboard as a table: scene, start, end, visual, audio, text, words, and a link to each picture. The links work for an hour; save the pictures you want to keep.",
    })
  } catch {
    toast.add({ type: "error", title: "Could not copy", description: "The browser did not allow it. Save the pictures by hand." })
  }
}
