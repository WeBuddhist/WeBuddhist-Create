"use client"

import { startTransition, useOptimistic, useRef } from "react"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"

import { CaretDownIcon, FilmStripIcon, MicrophoneIcon, WarningCircleIcon } from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Spinner } from "@/components/ui/spinner"
import { unwrap } from "@/components/publish/unwrap"
import { ClipStatus, currentClip, GoneClips, SceneClip, voiced } from "@/components/script/scene-clip"
import { currentFrame, FrameStatus, GoneFrames, pictured, SceneFrame } from "@/components/script/scene-frame"
import { SceneSummary, SceneTimes } from "@/components/script/scenes"
import { VoiceChoice } from "@/components/script/voice-choice"
import { MakeStorybook } from "@/components/storybook/make-storybook"
import { chooseVoiceAction } from "@/app/studio/script/actions"
import type { FrameView } from "@/lib/frames"
import type { ScriptView } from "@/lib/scripts"
import { scenes as scenesOf, VOICES, type Scene, type Voice } from "@/lib/script/rules"
import type { ClipView } from "@/lib/voice"

/* The Storyboard column of the board: one card per scene of the script,
   with when it begins and ends and its two sides, what is seen
   (scene-frame.tsx: the frame and the visual direction it is drawn from)
   and what is heard (scene-clip.tsx: the clip and the words it reads),
   beside each other where the card is wide enough and one under the other
   where it is not. Under the cards, how many scenes there are and where
   their times come from. This is the view a creator checks before taking
   the script to a video tool, and the shape such a tool will read.

   A scene is drawn, and recorded, one at a time or all at once ("Draw all
   scenes" and "Record all scenes", or the missing ones once some are
   there); the two go on apart from each other. The frames are drawn in
   the approved look, with the sheets of the cast in the scene beside the
   prompt, so nothing can be drawn before the look is approved; the
   voice-over does not wait for it. While any of the cast has no sheet, a
   warning above the cards says the frames will not keep them the same,
   and to draw the sheets first. The voice is chosen for the whole story,
   behind a button that names it. Frames and clips of scenes that are no
   longer in the script are listed apart. The storyboard is copied from the
   page's Copy menu (copy-menu.tsx), with the script's other copies. Above
   the cards, once there is a frame, is the way to a storybook of the story. */

type Props = {
  script: ScriptView
  /** Whether this deployment can draw pictures. */
  drawing: boolean
  /** Whether this deployment can record a voice-over. */
  speaking: boolean
  /** The storybooks its owner has made from it. */
  storybooks: { id: string; title: string }[]
  /** How long each scene's recording plays, where it has one (measuredDurations), for the times on the cards. */
  durations: (number | null)[]
  onError: (message: string | null) => void
}

/** A scene with every frame drawn and every clip recorded for it, newest first. */
type Entry = { scene: Scene; frames: FrameView[]; clips: ClipView[] }

const byScene = (script: ScriptView, durations: (number | null)[]): Entry[] =>
  scenesOf(script.body, durations).map((scene) => ({
    scene,
    frames: script.frames.filter((frame) => frame.sceneIndex === scene.index),
    clips: script.audio.filter((clip) => clip.sceneIndex === scene.index),
  }))

/** Names as a list is read out: "Pema", "Pema and Gen-la", "Pema, Gen-la and the tree". */
const named = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`)

/* The voice the story is read in. One just chosen shows at once, and goes
   on showing until the page has its new copy of the script: the save is
   answered before that copy is on the page, so showing the choice only
   while it is being saved would let the old voice back for a moment.
   A choice that could not be saved goes back by itself, and says why. */
function useVoice(script: ScriptView, onError: (message: string | null) => void) {
  const [voice, showVoice] = useOptimistic<string, Voice>(script.voice, (_, next) => next)
  const saving = useRef<Promise<void> | null>(null)
  const choose = (next: Voice) => {
    onError(null)
    startTransition(async () => {
      showVoice(next)
      const save = unwrap(chooseVoiceAction(script.id, next))
      saving.current = save
      try {
        await save
      } catch (failure) {
        onError(failure instanceof Error ? failure.message : "The voice could not be saved. Try again.")
      } finally {
        if (saving.current === save) saving.current = null
      }
    })
  }
  /** Waits for a choice still being saved, so that a recording is read in the voice on show. */
  const saved = async () => {
    await saving.current
  }
  return { voice, choose, saved }
}

/** Asks for scenes to be drawn or recorded: those named, or every one (null), once `ready`. The page then shows each as it arrives. */
function useSceneRun(url: string, unavailable: string, onError: (message: string | null) => void, ready?: () => Promise<void>) {
  const router = useRouter()
  const run = useMutation({
    mutationFn: async (sceneIndexes: number[] | null) => {
      await ready?.()
      const response = await fetch(url, {
        method: "POST",
        headers: sceneIndexes === null ? undefined : { "content-type": "application/json" },
        body: sceneIndexes === null ? undefined : JSON.stringify({ scenes: sceneIndexes }),
      })
      if (response.ok) return
      const answer = (await response.json().catch(() => null)) as { message?: string } | null
      throw new Error(answer?.message ?? (response.status === 503 ? unavailable : "That did not work. Try again."))
    },
    onMutate: () => onError(null),
    onSuccess: () => router.refresh(),
    onError: (failure) => onError(failure.message),
  })
  const asked = run.isPending ? run.variables : []
  return {
    ask: run.mutate,
    pending: run.isPending,
    /** Whether more than one scene has been asked for and not yet answered. */
    askingMany: asked === null || asked.length > 1,
    asking: (sceneIndex: number) => asked === null || asked.includes(sceneIndex),
  }
}

export function StoryboardColumn({ script, drawing, speaking, storybooks, durations, onError }: Props) {
  const list = byScene(script, durations)
  const approved = script.look.approvedAt !== null
  const drawable = script.mine && approved && drawing && list.length > 0
  const recordable = script.mine && speaking && list.length > 0

  const draw = useSceneRun(`/api/scripts/${script.id}/frames`, "Pictures cannot be made on this deployment.", onError)
  const { voice, choose, saved } = useVoice(script, onError)
  const record = useSceneRun(`/api/scripts/${script.id}/voice`, "The voice-over cannot be recorded on this deployment.", onError, saved)

  const anyDrawing = script.frames.some((frame) => frame.status === "drawing")
  const anyRecording = script.audio.some((clip) => clip.status === "recording")
  const undrawn = list
    .filter(({ frames }) => !pictured(frames) && !frames.some((frame) => frame.status === "drawing"))
    .map(({ scene }) => scene.index)
  const unrecorded = list
    .filter(({ clips }) => !voiced(clips) && !clips.some((clip) => clip.status === "recording"))
    .map(({ scene }) => scene.index)
  const anyPicture = script.frames.some((frame) => frame.picture?.url)
  // One button leads: drawing the story, and once that has begun or cannot be done, recording it.
  const drawLeads = drawable && script.frames.length === 0
  // The cast the frames would be drawn without: the model has only words for them, and draws each of them anew every time.
  const unsheeted = script.look.characters.filter((member) => member.sheet === null).map((member) => member.name)

  return (
    <div className="flex flex-col gap-4">
      {list.length === 0 ? <p className="text-sm text-muted-foreground">This script has no scenes yet.</p> : null}

      {script.mine && !approved && list.length > 0 ? (
        <p className="text-sm text-pretty text-muted-foreground">
          The frames are drawn in the look, with the cast&apos;s sheets beside each prompt. Approve the look first.
          {recordable ? " The voice-over can be recorded without it." : ""}
        </p>
      ) : null}
      {script.mine && approved && !drawing ? (
        <p className="text-sm text-pretty text-muted-foreground">Pictures cannot be drawn on this deployment.</p>
      ) : null}
      {script.mine && !speaking ? (
        <p className="text-sm text-pretty text-muted-foreground">The voice-over cannot be recorded on this deployment.</p>
      ) : null}

      {drawable && unsheeted.length > 0 ? (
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

      {(drawable && undrawn.length > 0) || recordable ? (
        <Collapsible className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {drawable && undrawn.length > 0 ? (
              <Button
                size="sm"
                variant={drawLeads ? "default" : "outline"}
                disabled={draw.pending || anyDrawing}
                onClick={() => draw.ask(script.frames.length === 0 ? null : undrawn)}
              >
                {draw.askingMany ? <Spinner data-icon="inline-start" /> : <FilmStripIcon data-icon="inline-start" />}
                {script.frames.length === 0
                  ? "Draw all scenes"
                  : undrawn.length === 1
                    ? "Draw the missing scene"
                    : `Draw the ${undrawn.length} missing scenes`}
              </Button>
            ) : null}
            {recordable && unrecorded.length > 0 ? (
              <Button
                size="sm"
                variant={script.audio.length === 0 && !drawLeads ? "default" : "outline"}
                disabled={record.pending || anyRecording}
                onClick={() => record.ask(script.audio.length === 0 ? null : unrecorded)}
              >
                {record.askingMany ? <Spinner data-icon="inline-start" /> : <MicrophoneIcon data-icon="inline-start" />}
                {script.audio.length === 0
                  ? "Record all scenes"
                  : unrecorded.length === 1
                    ? "Record the missing scene"
                    : `Record the ${unrecorded.length} missing scenes`}
              </Button>
            ) : null}
            {recordable ? (
              <CollapsibleTrigger render={<Button size="sm" variant="outline" />}>
                Voice: {VOICES.find(({ key }) => key === voice)?.label ?? voice}
                <CaretDownIcon
                  data-icon="inline-end"
                  className="transition-transform group-aria-expanded/button:rotate-180 motion-reduce:transition-none"
                />
              </CollapsibleTrigger>
            ) : null}
          </div>
          {recordable ? (
            <CollapsibleContent>
              <VoiceChoice chosen={voice} disabled={anyRecording || record.pending} onChoose={choose} onError={onError} />
            </CollapsibleContent>
          ) : null}
        </Collapsible>
      ) : null}

      {script.mine && (script.frames.length > 0 || storybooks.length > 0) ? (
        <MakeStorybook script={script} storybooks={storybooks} onError={onError} />
      ) : null}

      <ol className="flex flex-col gap-4">
        {list.map(({ scene, frames, clips }) => {
          const headingId = `scene-${scene.index}`
          return (
            <li key={scene.index} aria-labelledby={headingId} className="@container flex flex-col gap-4 rounded-lg border p-4 text-sm">
              <header className="flex flex-wrap items-center gap-2">
                <h3 id={headingId} className="font-heading font-medium text-primary tabular-nums">
                  Scene {scene.index}
                </h3>
                <SceneTimes scene={scene} className="text-muted-foreground tabular-nums" />
                <FrameStatus frame={currentFrame(frames)} />
                <ClipStatus clip={currentClip(clips)} />
              </header>
              <div className="grid gap-8 @3xl:grid-cols-2">
                <SceneFrame
                  script={script}
                  scene={scene}
                  frames={frames}
                  drawable={drawable}
                  asking={draw.asking(scene.index)}
                  onDraw={() => draw.ask([scene.index])}
                  onError={onError}
                />
                <SceneClip
                  script={script}
                  scene={scene}
                  clips={clips}
                  recordable={recordable}
                  asking={record.asking(scene.index)}
                  onRecord={() => record.ask([scene.index])}
                  onError={onError}
                />
              </div>
            </li>
          )
        })}
      </ol>

      <SceneSummary scenes={list.map(({ scene }) => scene)} />

      <GoneFrames script={script} frames={script.frames.filter((frame) => frame.sceneIndex > list.length)} onError={onError} />
      <GoneClips script={script} clips={script.audio.filter((clip) => clip.sceneIndex > list.length)} onError={onError} />
    </div>
  )
}
