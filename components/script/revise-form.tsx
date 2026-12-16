"use client"

import { useId, useState } from "react"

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
        <FieldLabel htmlFor={`${id}-notes`}>What should change?</FieldLabel>
        <Textarea
          id={`${id}-notes`}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={MAX_PROMPT_LENGTH}
          rows={3}
          required
          autoFocus
          placeholder="Make the ending quieter, and say the lesson only once"
          aria-describedby={`${id}-notes-help`}
          className="min-h-0 text-sm"
        />
        <FieldDescription id={`${id}-notes-help`}>
          The script is written again from the same plan, with your notes. This one stays in My scripts.
        </FieldDescription>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || !notes.trim()}>
          Revise the script
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
