import type { ReactNode } from "react"

import { ScriptText } from "@/components/script/script-text"
import { durationLabel, spokenSeconds, timeLabel, type Scene } from "@/lib/script/rules"

/* The parts of a scene as the board shows them, the way the creators who
   make the videos lay a scene out: when it begins and ends, and three
   sections: the visual direction (what is on screen, from the model's
   Visual note), the voice-over and audio (the words themselves, with their
   marks leading to the same list of sources as the script, and the Audio
   note under them), and the on-screen text, shown only where the scene has
   some. The times come from the words at 140 a minute
   (lib/script/rules.ts), or from the recorded voice-over once every scene
   has a clip; writing without spaces between words and no recording has
   none. The storyboard's cards (storyboard-column.tsx) are where a scene
   is read whole, under its frame, and the Voice column's players carry its
   times; the summary under the storyboard says how many scenes there are
   and where their times come from. */

/** How many scenes there are, how long they come to, and where their times come from. */
export function SceneSummary({ scenes }: { scenes: Scene[] }) {
  if (scenes.length === 0) return null
  const measured = scenes.every((scene) => scene.measured)
  const words = scenes.reduce<number | null>((sum, scene) => (sum === null || scene.words === null ? null : sum + scene.words), 0)
  const total = measured ? scenes[scenes.length - 1].endSeconds : words === null ? null : spokenSeconds(words)
  return (
    <p className="text-sm text-pretty text-muted-foreground">
      <span className="tabular-nums">
        {scenes.length === 1 ? "1 scene" : `${scenes.length} scenes`}
        {total === null ? "" : measured ? `, ${durationLabel(total)} as recorded` : `, about ${durationLabel(total)} to say`}.
      </span>{" "}
      {total === null
        ? "The words cannot be timed until every scene is recorded."
        : measured
          ? "Times are where each scene begins and ends in the recorded voice-over."
          : "Times are where each scene begins and ends when the script is read at an unhurried pace."}
    </p>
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
        <ScriptText body={scene.narration} numbering={body} sourcesAt={sourcesAt} className="max-w-prose" />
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
      <h4 className="text-xs font-medium tracking-wider text-muted-foreground uppercase">{label}</h4>
      {children}
    </div>
  )
}
