"use client"

import { useId, useState } from "react"
import { ArrowsClockwiseIcon, CheckCircleIcon, EyeIcon, WarningCircleIcon } from "@phosphor-icons/react"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { MAX_PROMPT_LENGTH, type Review } from "@/lib/script/rules"
import { cn } from "@/lib/utils"

/* What the fresh-eyes reviewer said of a script: the story as it
   understood it from the words alone, its verdict, and its notes, each
   with the scene, the problem and a fix. The reviewer saw nothing but the
   script, so "understood" is what a listener will take from it. With
   `onRevise`, a box for the creator's own notes and a button that writes
   the script again with both. */

type Props = {
  review: Review
  /** Given on the Write page, where a revision can be asked for. */
  onRevise?: (notes: string) => void
  busy?: boolean
  className?: string
}

export function ReviewCard({ review, onRevise, busy = false, className }: Props) {
  const [notes, setNotes] = useState("")
  const id = useId()
  const passed = review.verdict === "pass"
  return (
    <div className={cn("flex flex-col gap-4 text-sm", className)}>
      <p className={cn("flex items-start gap-2 font-medium", passed ? "text-foreground" : "text-destructive")}>
        {passed ? <CheckCircleIcon className="mt-0.5 shrink-0" /> : <WarningCircleIcon className="mt-0.5 shrink-0" />}
        <span>
          {passed ? "A listener would follow this story." : "A listener would lose this story."}{" "}
          <span className="font-normal text-muted-foreground">
            {review.notes.length === 0
              ? "The reviewer had no notes."
              : review.notes.length === 1
                ? "One note."
                : `${review.notes.length} notes.`}
          </span>
        </span>
      </p>
      <div className="flex flex-col gap-1">
        <h3 className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          <EyeIcon /> What a fresh reader understood
        </h3>
        <p className="text-pretty break-words whitespace-pre-line">{review.understood}</p>
      </div>
      {review.notes.length > 0 ? (
        <ol className="flex flex-col gap-3" aria-label="The reviewer's notes">
          {review.notes.map((note, index) => (
            <li key={index} className="flex flex-col gap-0.5 border-s-2 ps-3">
              <p className="text-xs font-medium text-muted-foreground">
                {note.scene === null ? "Whole script" : `Scene ${note.scene}`}
                {note.sure ? "" : " · not sure"}
              </p>
              <p className="text-pretty break-words">{note.problem}</p>
              <p className="text-pretty break-words text-muted-foreground">
                <span className="font-medium">Fix: </span>
                {note.fix}
              </p>
            </li>
          ))}
        </ol>
      ) : null}
      {onRevise ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            onRevise(notes.trim())
          }}
        >
          <Field>
            <FieldLabel htmlFor={`${id}-notes`}>Revise with these notes</FieldLabel>
            <Textarea
              id={`${id}-notes`}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={MAX_PROMPT_LENGTH}
              rows={3}
              placeholder="Anything to add to the reviewer's notes, or to overrule"
              aria-describedby={`${id}-notes-help`}
              className="min-h-0 text-sm"
            />
            <FieldDescription id={`${id}-notes-help`}>
              The script is written again from the same plan, with the reviewer&apos;s notes and yours. This one stays in My scripts.
            </FieldDescription>
          </Field>
          <div>
            <Button type="submit" variant="outline" size="sm" disabled={busy}>
              <ArrowsClockwiseIcon data-icon="inline-start" />
              Revise the script
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  )
}
