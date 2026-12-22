"use client"

import { useId } from "react"
import { cn } from "cn"

import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { LONGEST, MAX_NOTE_LENGTH, type Longest } from "@/lib/clipper/rules"

const LENGTHS: Record<Longest, string> = { 90: "Up to 90 seconds", 180: "Up to 3 minutes" }

/* What a creator can say about the clips they want: what to look for, and
   how long a clip may be. The same two questions are asked when a video
   is brought and when clips are proposed again. */
export function AskedFor({
  note,
  longest,
  onNote,
  onLongest,
  disabled = false,
}: {
  note: string
  longest: Longest
  onNote: (note: string) => void
  onLongest: (longest: Longest) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-note`}>What should the clips be about? (optional)</Label>
        <Textarea
          id={`${id}-note`}
          value={note}
          onChange={(event) => onNote(event.target.value)}
          maxLength={MAX_NOTE_LENGTH}
          disabled={disabled}
          placeholder="The story about the two monks, or anything on patience"
        />
      </div>
      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="mb-2 text-xs leading-none">How long may a clip be?</legend>
        <div className="flex flex-wrap gap-2">
          {LONGEST.map((seconds) => (
            <label
              key={seconds}
              className={cn(
                "flex h-8 cursor-pointer items-center rounded-md border px-2.5 text-xs font-medium has-focus-visible:ring-1 has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:opacity-50",
                longest === seconds ? "border-primary bg-primary/10 text-foreground" : "hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name={`${id}-longest`}
                className="sr-only"
                checked={longest === seconds}
                onChange={() => onLongest(seconds)}
              />
              {LENGTHS[seconds]}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}
