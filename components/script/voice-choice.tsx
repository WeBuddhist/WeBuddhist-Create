"use client"

import { useId, useRef, useState } from "react"
import { useTranslations } from "next-intl"

import { GenderFemaleIcon, GenderMaleIcon, PlayIcon, StopIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field"
import { VOICES, type Voice } from "@/lib/script/rules"

/* The voice the story is read in, for the clips recorded from now on.
   Clips already recorded keep the voice they were read in. Each voice can
   be heard before it is chosen: its sample is a file recorded once
   (scripts/record-voice-samples.mjs), so listening calls no model. Taken
   off the page, as when the storyboard folds it away, it falls silent.
   Which voice is chosen, and saving it, are the storyboard's (useVoice). */
export function VoiceChoice({
  chosen,
  disabled,
  onChoose,
  onError,
}: {
  chosen: string
  disabled: boolean
  onChoose: (voice: Voice) => void
  onError: (message: string | null) => void
}) {
  const t = useTranslations("script.voiceChoice")
  const group = useId()
  const sample = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState<Voice | null>(null)
  const listen = (voice: Voice) => {
    const audio = sample.current
    if (!audio) return
    if (playing === voice) {
      audio.pause()
      setPlaying(null)
      return
    }
    onError(null)
    audio.src = `/voices/${voice}.mp3`
    setPlaying(voice)
    audio.play().catch((failure: unknown) => {
      // Another sample was started, or this one stopped, before it began.
      if (failure instanceof DOMException && failure.name === "AbortError") return
      setPlaying(null)
      onError(t("failed"))
    })
  }

  return (
    <FieldSet className="gap-2">
      <FieldLegend variant="label">{t("legend")}</FieldLegend>
      <FieldDescription>{t("help")}</FieldDescription>
      <audio ref={sample} preload="none" onEnded={() => setPlaying(null)} className="hidden" />
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {VOICES.map((voice) => (
          <li key={voice.key} className="flex items-center rounded-md border pe-1 text-sm has-checked:border-primary">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2 ps-3 has-disabled:cursor-not-allowed has-disabled:opacity-50">
              <input
                type="radio"
                name={group}
                value={voice.key}
                checked={chosen === voice.key}
                disabled={disabled}
                onChange={() => onChoose(voice.key)}
                className="shrink-0 accent-primary"
              />
              <span className="flex min-w-0 items-center gap-1">
                {voice.gender === "female" ? (
                  <GenderFemaleIcon aria-hidden className="size-4 shrink-0 text-pink-500 dark:text-pink-400" />
                ) : (
                  <GenderMaleIcon aria-hidden className="size-4 shrink-0 text-blue-500 dark:text-blue-400" />
                )}
                {voice.label}
                <span className="sr-only">{t("gender", { gender: voice.gender })}</span>
                <span className="truncate text-muted-foreground">· {t(`notes.${voice.key}`)}</span>
              </span>
            </label>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => listen(voice.key)}
              aria-label={playing === voice.key ? t("stop", { voice: voice.label }) : t("listen", { voice: voice.label })}
            >
              {playing === voice.key ? <StopIcon /> : <PlayIcon />}
            </Button>
          </li>
        ))}
      </ul>
    </FieldSet>
  )
}
