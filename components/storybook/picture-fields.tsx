"use client"

import { useId } from "react"

import { Choices } from "@/components/storybook/choices"
import type { MediaView } from "@/lib/media-rules"
import type { Opening } from "@/lib/storybook/rules"

type Placed = Pick<Opening, "pictureId" | "fit" | "focusX" | "focusY">

/** Which of the book's pictures is on a page, and how it sits there. */
export function PictureFields({
  placed,
  pictures,
  onChange,
}: {
  placed: Placed
  pictures: MediaView[]
  onChange: (change: Partial<Placed>, field: string | null) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="min-w-0">
        <legend className="mb-2 text-xs font-medium">Picture</legend>
        <div className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto p-0.5">
          {pictures.map((picture, index) => (
            <button
              key={picture.id}
              type="button"
              aria-pressed={placed.pictureId === picture.id}
              aria-label={`Picture ${index + 1}`}
              onClick={() => onChange({ pictureId: picture.id, focusX: 50, focusY: 50 }, null)}
              className="aspect-4/3 overflow-hidden border bg-muted outline-primary focus-visible:outline-2 aria-pressed:outline-2"
            >
              {picture.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- a signed link to the creator's own bucket, good for an hour.
                <img src={picture.url} alt="" loading="lazy" className="size-full object-cover" />
              ) : null}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={placed.pictureId === null}
            onClick={() => onChange({ pictureId: null }, null)}
            className="aspect-4/3 border border-dashed text-xs text-muted-foreground outline-primary hover:bg-muted focus-visible:outline-2 aria-pressed:outline-2"
          >
            None
          </button>
        </div>
      </fieldset>
      {placed.pictureId ? (
        <>
          <Choices
            legend="On the page"
            options={[
              { value: "whole", label: "Show all of it" },
              { value: "fill", label: "Fill the page" },
            ]}
            value={placed.fit}
            onChange={(fit) => onChange({ fit }, null)}
          />
          {placed.fit === "fill" ? (
            <div className="grid grid-cols-2 gap-4">
              <Slide id={`${id}-x`} label="Left to right" value={placed.focusX} onChange={(focusX) => onChange({ focusX }, "focusX")} />
              <Slide id={`${id}-y`} label="Top to bottom" value={placed.focusY} onChange={(focusY) => onChange({ focusY }, "focusY")} />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

function Slide({ id, label, value, onChange }: { id: string; label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label htmlFor={id} className="flex min-w-0 flex-col gap-2 text-xs font-medium">
      {label}
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full cursor-pointer accent-primary"
      />
    </label>
  )
}
