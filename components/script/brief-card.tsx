"use client"

import { useId, useState } from "react"
import { useTranslations } from "next-intl"

import { ArrowCounterClockwiseIcon, PenNibIcon } from "@/components/icons"
import { useSkillWords } from "@/components/script/skill-words"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import type { Brief } from "@/lib/script/rules"
import { skillOf, type Skill } from "@/lib/script/skills"
import { cn } from "@/lib/utils"

/* The story's plan, as the Write page shows it after the story agent has
   planned it: the one sentence of meaning, the character, the setting,
   its beats (the skill's, lib/script/skills.ts) and the teaching, each a box the creator can change
   before anything is written from it. Under it, "Write the script" sends
   the brief as it now stands, and "Try another story" asks for a
   different plan of the same idea. Once the script has been asked for the
   card is read-only, so what was written from is what is shown. */

type Props = {
  brief: Brief
  /** False once the script is being written from it: the plan is then what it was. */
  editable: boolean
  busy: boolean
  onWrite: (brief: Brief) => void
  onAnother: () => void
  className?: string
}

type SkillWords = ReturnType<typeof useSkillWords>

/** The brief's three fixed parts, named as its skill names them. */
const fieldsOf = (skill: Skill, words: SkillWords) =>
  (["meaning", "character", "setting"] as const).map((key) => ({ key, ...words.field(skill, key), rows: 2 }))

/** The parts the plan is written in, each named in the page's language. */
const beatsOf = (skill: Skill, words: SkillWords) => skill.beats.map((beat) => ({ key: beat.key, ...words.beat(skill, beat) }))

export function BriefCard({ brief: given, editable, busy, onWrite, onAnother, className }: Props) {
  const t = useTranslations("script.briefCard")
  const words = useSkillWords()
  const [brief, setBrief] = useState(given)
  const id = useId()
  const set = (change: Partial<Brief>) => setBrief((before) => ({ ...before, ...change }))
  const skill = skillOf(brief)
  const fields = fieldsOf(skill, words)
  const setBeat = (key: string, value: string) => set({ beats: { ...brief.beats, [key]: value } })
  const complete = [
    brief.meaning,
    brief.character,
    brief.setting,
    brief.teaching,
    ...skill.beats.map((beat) => brief.beats[beat.key] ?? ""),
  ].every((value) => value.trim())

  return (
    <form
      className={cn("flex flex-col gap-5", className)}
      aria-label={t("plan")}
      onSubmit={(event) => {
        event.preventDefault()
        onWrite(brief)
      }}
    >
      <div className="flex flex-col gap-4">
        {fields.map((field) => (
          <Field key={field.key}>
            <FieldLabel htmlFor={`${id}-${field.key}`}>{field.label}</FieldLabel>
            <Box
              id={`${id}-${field.key}`}
              value={brief[field.key]}
              onChange={(value) => set({ [field.key]: value })}
              editable={editable}
              rows={field.rows}
              hint={field.hint}
            />
          </Field>
        ))}
      </div>
      <ol className="flex flex-col gap-4" aria-label={t("beats")}>
        {beatsOf(skill, words).map((beat, index) => (
          <li key={beat.key}>
            <Field>
              <FieldLabel htmlFor={`${id}-${beat.key}`}>
                <span className="text-muted-foreground tabular-nums">{index + 1}.</span> {beat.label}
              </FieldLabel>
              <Box
                id={`${id}-${beat.key}`}
                value={brief.beats[beat.key] ?? ""}
                onChange={(value) => setBeat(beat.key, value)}
                editable={editable}
                rows={3}
                hint={beat.hint}
              />
            </Field>
          </li>
        ))}
      </ol>
      <Field>
        <FieldLabel htmlFor={`${id}-teaching`}>{t("teaching")}</FieldLabel>
        <Box
          id={`${id}-teaching`}
          value={brief.teaching}
          onChange={(value) => set({ teaching: value })}
          editable={editable}
          rows={2}
          hint=""
        />
      </Field>
      {editable ? (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy || !complete}>
            <PenNibIcon data-icon="inline-start" />
            {t("write")}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onAnother}>
            <ArrowCounterClockwiseIcon data-icon="inline-start" />
            {t("another")}
          </Button>
        </div>
      ) : null}
    </form>
  )
}

/** One part of the plan: a box while the plan is open, the words once it is not. */
function Box({
  id,
  value,
  onChange,
  editable,
  rows,
  hint,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  editable: boolean
  rows: number
  hint: string
}) {
  if (!editable) {
    return (
      <p id={id} className="text-sm text-pretty break-words whitespace-pre-line">
        {value}
      </p>
    )
  }
  return (
    <Textarea
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      rows={rows}
      placeholder={hint || undefined}
      aria-description={hint || undefined}
      className="min-h-0 text-sm leading-relaxed"
    />
  )
}

/** The plan set for reading, where it is not being edited: the script's page, a shared script. */
export function BriefSummary({ brief }: { brief: Brief }) {
  const t = useTranslations("script.briefCard")
  const words = useSkillWords()
  const skill = skillOf(brief)
  return (
    <dl className="flex flex-col gap-3 text-sm">
      {fieldsOf(skill, words).map((field) => (
        <div key={field.key} className="flex flex-col gap-0.5">
          <dt className="font-medium">{field.label}</dt>
          <dd className="text-pretty break-words whitespace-pre-line text-muted-foreground">{brief[field.key]}</dd>
        </div>
      ))}
      {beatsOf(skill, words).map((beat, index) => (
        <div key={beat.key} className="flex flex-col gap-0.5">
          <dt className="font-medium">
            <span className="text-muted-foreground tabular-nums">{index + 1}.</span> {beat.label}
          </dt>
          <dd className="text-pretty break-words whitespace-pre-line text-muted-foreground">{brief.beats[beat.key]}</dd>
        </div>
      ))}
      <div className="flex flex-col gap-0.5">
        <dt className="font-medium">{t("teaching")}</dt>
        <dd className="text-pretty break-words whitespace-pre-line text-muted-foreground">{brief.teaching}</dd>
      </div>
    </dl>
  )
}
