import type { ReactNode } from "react"

import { ScriptText } from "@/components/script/script-text"
import { durationLabel, scenes as scenesOf, spokenSeconds, timeLabel, type Scene } from "@/lib/script/rules"

/* A script as the scenes of the video it may become: one per paragraph,
   each with when it begins and ends, and three sections, the way the
   creators who make the videos lay a scene out: the visual direction (what
   is on screen, from the model's Visual note), the voice-over and audio
   (the words themselves, with their marks leading to the same list of
   sources as the script, and the Audio note under them), and the on-screen
   text, shown only where the scene has some. The times come from the words
   at 140 a minute (lib/script/rules.ts), or from the recorded voice-over
   once every scene has a clip; writing without spaces between words and
   no recording has none. This is the view a creator checks before taking the
   script to a video tool, and the shape such a tool will read. The
   storyboard's cards (storyboard-column.tsx) show the same three sections
   under each frame. */

type Props = {
  body: string
  /** The page whose list of sources the marks lead to. Left out, it is this page. */
  sourcesAt?: string | null
  /** How long each scene's recording plays, where it has one (measuredDurations). */
  durations?: (number | null)[]
}

export function Scenes({ body, sourcesAt, durations }: Props) {
  const list = scenesOf(body, durations)
  if (list.length === 0) return <p className="text-sm text-muted-foreground">This script has no scenes yet.</p>
  const measured = list.every((scene) => scene.measured)
  const words = list.reduce<number | null>((sum, scene) => (sum === null || scene.words === null ? null : sum + scene.words), 0)
  const total = measured ? list[list.length - 1].endSeconds : words === null ? null : spokenSeconds(words)
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-4">
        {list.map((scene) => (
          <li key={scene.index} className="grid gap-x-4 gap-y-3 border p-4 sm:grid-cols-[6rem_minmax(0,1fr)]">
            <div className="flex items-baseline gap-2 text-sm sm:flex-col sm:gap-0.5">
              <span className="font-medium text-primary tabular-nums">Scene {scene.index}</span>
              <SceneTimes scene={scene} className="text-muted-foreground tabular-nums" />
            </div>
            <SceneSections scene={scene} body={body} sourcesAt={sourcesAt} />
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground tabular-nums">
        {list.length === 1 ? "1 scene" : `${list.length} scenes`}
        {total === null ? "" : measured ? `, ${durationLabel(total)} as recorded` : `, about ${durationLabel(total)} to say`}.{" "}
        {measured
          ? "Times are where each scene begins and ends in the recorded voice-over."
          : "Times are where each scene begins and ends when the script is read at an unhurried pace."}
      </p>
    </div>
  )
}

/** When a scene begins and ends, as "0:00 to 0:14"; nothing when the words cannot be timed. */
export function SceneTimes({ scene, className }: { scene: Scene; className?: string }) {
  if (scene.startSeconds === null || scene.endSeconds === null) return null
  return <span className={className}>{`${timeLabel(scene.startSeconds)} to ${timeLabel(scene.endSeconds)}`}</span>
}

/** The three sections of a scene: what is on screen, what is heard, what is written. */
export function SceneSections({ scene, body, sourcesAt }: { scene: Scene; body: string; sourcesAt?: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Section label="Visual direction">
        <p className="text-sm text-pretty break-words text-muted-foreground">
          {scene.visual ?? <span className="italic">No visual note</span>}
        </p>
      </Section>
      <Section label="Voice-over and audio">
        <ScriptText body={scene.narration} numbering={body} sourcesAt={sourcesAt} className="text-[0.95rem]" />
        <p className="text-sm text-pretty break-words text-muted-foreground">
          {scene.audio ?? <span className="italic">No audio note</span>}
        </p>
      </Section>
      {scene.text === null ? null : (
        <Section label="On-screen text">
          <p className="text-sm text-pretty break-words">{scene.text}</p>
        </Section>
      )}
    </div>
  )
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</h4>
      {children}
    </div>
  )
}
