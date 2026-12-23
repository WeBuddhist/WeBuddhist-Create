"use client"

import { useId, useState } from "react"

import { captionClipAction, type ClipResult } from "@/app/studio/clipper/actions"
import { CaretDownIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { clock, MAX_CAPTION_LENGTH, type ClipView, type ShownCue } from "@/lib/clipper/rules"

/* Whether the clip's words are written on its picture, and the words
   themselves to check, a line as it will show at a time. They come from
   the same words the clip was cut from; a line that was heard wrongly is
   typed over, and one emptied shows nothing. */
export function ClipCaptions({
  clip,
  lines,
  disabled,
  save,
}: {
  clip: ClipView
  /** The clip's captions as they stand, once what was said has been read; null until then. */
  lines: ShownCue[] | null
  disabled: boolean
  /** Keeps a change to the clip, showing what it makes of the clip meanwhile; answers whether it was kept. */
  save: (change: () => Promise<ClipResult>, hoped?: Partial<ClipView>) => Promise<boolean>
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const corrected = Object.keys(clip.captionEdits).length
  const caption = (on: boolean, edits = clip.captionEdits) =>
    void save(() => captionClipAction(clip.id, on, edits), { captions: on, captionEdits: edits })

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <label htmlFor={`${id}-on`} className="flex min-h-6 cursor-pointer items-center gap-2 text-xs">
          <Checkbox id={`${id}-on`} checked={clip.captions} disabled={disabled} onCheckedChange={(on) => caption(on === true)} />
          Write the words on the picture
        </label>
        {clip.captions && lines && lines.length > 0 ? (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={open}
            aria-controls={open ? `${id}-lines` : undefined}
            onClick={() => setOpen(!open)}
          >
            {open ? "Hide the words" : corrected > 0 ? `Check the words (${corrected} changed)` : "Check the words"}
            <CaretDownIcon data-icon="inline-end" className={open ? "rotate-180" : undefined} />
          </Button>
        ) : null}
      </div>
      {clip.captions && !open ? (
        <p className="text-xs text-pretty text-muted-foreground">
          Play the clip to see them. Read them before you make it: a name or a term may have been heard wrongly.
        </p>
      ) : null}
      {clip.captions && open && lines ? (
        <div className="overflow-hidden rounded-md border">
          <ol id={`${id}-lines`} className="flex max-h-64 scroll-fade-y flex-col gap-1.5 overflow-y-auto overscroll-contain p-2">
            {lines.map((line) => (
              // Keyed by its words too: once a correction is kept, the box holds what the studio kept.
              <li key={`${line.key}:${line.text}`} className="flex items-center gap-2">
                <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                  {clock(clip.startMs + line.startMs)}
                </span>
                <Input
                  defaultValue={line.text}
                  maxLength={MAX_CAPTION_LENGTH}
                  placeholder="Nothing is shown here"
                  disabled={disabled}
                  aria-label={`The words shown at ${clock(clip.startMs + line.startMs)}`}
                  className="h-7 text-xs"
                  onBlur={(event) => {
                    const text = event.target.value.replace(/\s+/g, " ").trim()
                    if (text !== line.text) caption(true, { ...clip.captionEdits, [line.key]: text })
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur()
                  }}
                />
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  )
}
