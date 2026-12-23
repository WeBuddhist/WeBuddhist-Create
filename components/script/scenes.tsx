import type { ReactNode } from "react"
import { useTranslations } from "next-intl"

import { useDurationText } from "@/components/script/duration"
import { ScriptText } from "@/components/script/script-text"
import { spokenSeconds, timeLabel, type Scene } from "@/lib/script/rules"

/* The parts of a scene as the board shows them, the way the creators who
   make the videos lay a scene out: when it begins and ends, and three
   sections on its two sides. What is seen is the visual direction (from
   the model's Visual note) and the on-screen text, shown only where the
   scene has some; what is heard is the voice-over and audio (the words
   themselves, with their marks leading to the same list of sources as the
   script, and the Audio note under them). The times come from the words
   at 140 a minute (lib/script/rules.ts), or from the recorded voice-over
   once every scene has a clip; writing without spaces between words and no
   recording has none. The storyboard's cards (storyboard-column.tsx) are
   where a scene is read whole, each side under its frame or its clip; the
   summary under them says how many scenes there are and where their times
   come from. */

/** How many scenes there are, how long they come to, and where their times come from. */
export function SceneSummary({ scenes }: { scenes: Scene[] }) {
  const t = useTranslations("script.scenes")
  const durationText = useDurationText()
  if (scenes.length === 0) return null
  const measured = scenes.every((scene) => scene.measured)
  const words = scenes.reduce<number | null>((sum, scene) => (sum === null || scene.words === null ? null : sum + scene.words), 0)
  const total = measured ? scenes[scenes.length - 1].endSeconds : words === null ? null : spokenSeconds(words)
  const figures = (chunks: ReactNode) => <span className="tabular-nums">{chunks}</span>
  return (
    <p className="text-sm text-pretty text-muted-foreground">
      {total === null
        ? t.rich("summary.untimed", { count: scenes.length, figures })
        : t.rich(measured ? "summary.recorded" : "summary.read", { count: scenes.length, duration: durationText(total), figures })}
    </p>
  )
}

/** When a scene begins and ends, as "0:00 to 0:14"; nothing when the words cannot be timed. */
export function SceneTimes({ scene, className }: { scene: Scene; className?: string }) {
  const t = useTranslations("script.scenes")
  if (scene.startSeconds === null || scene.endSeconds === null) return null
  return <span className={className}>{t("times", { start: timeLabel(scene.startSeconds), end: timeLabel(scene.endSeconds) })}</span>
}

/** What is seen in a scene: what is on screen, and what is written over it. */
export function SceneSeen({ scene }: { scene: Scene }) {
  const t = useTranslations("script.scenes")
  return (
    <>
      <Section label={t("visual")}>
        <p className="max-w-prose text-sm text-pretty break-words text-muted-foreground">
          {scene.visual ?? <span className="italic">{t("noVisual")}</span>}
        </p>
      </Section>
      {scene.text === null ? null : (
        <Section label={t("onScreen")}>
          <p className="max-w-prose text-sm text-pretty break-words">{scene.text}</p>
        </Section>
      )}
    </>
  )
}

/** What is heard in a scene: the words, and the sound under them. */
export function SceneHeard({ scene, body, sourcesAt }: { scene: Scene; body: string; sourcesAt?: string | null }) {
  const t = useTranslations("script.scenes")
  return (
    <Section label={t("heard")}>
      <ScriptText body={scene.narration} numbering={body} sourcesAt={sourcesAt} className="max-w-prose" />
      <p className="max-w-prose text-sm text-pretty break-words text-muted-foreground">
        {scene.audio ?? <span className="italic">{t("noAudio")}</span>}
      </p>
    </Section>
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
