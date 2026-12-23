"use client"

import { useId, useState } from "react"
import { useTranslations } from "next-intl"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { MAX_PROMPT_LENGTH } from "@/lib/script/rules"
import { cn } from "@/lib/utils"

type Props = {
  /** Asks for the script to be written again with these notes. */
  onRevise: (notes: string) => void
  onCancel: () => void
  /** A story is being planned or written, so a revision cannot be asked for yet. */
  busy: boolean
  className?: string
}

/* What to change in a finished script, in the creator's own words. The
   script is written again from the same plan, as a new script. */
export function ReviseForm({ onRevise, onCancel, busy, className }: Props) {
  const t = useTranslations("script.reviseForm")
  const actions = useTranslations("common.actions")
  const [notes, setNotes] = useState("")
  const id = useId()
  return (
    <form
      className={cn("flex w-full flex-col gap-3", className)}
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy && notes.trim()) onRevise(notes.trim())
      }}
    >
      <Field>
        <FieldLabel htmlFor={`${id}-notes`}>{t("label")}</FieldLabel>
        <Textarea
          id={`${id}-notes`}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={MAX_PROMPT_LENGTH}
          rows={3}
          required
          autoFocus
          placeholder={t("placeholder")}
          aria-describedby={`${id}-notes-help`}
          className="min-h-0 text-sm"
        />
        <FieldDescription id={`${id}-notes-help`}>{t("help")}</FieldDescription>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || !notes.trim()}>
          {t("submit")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {actions("cancel")}
        </Button>
      </div>
    </form>
  )
}
