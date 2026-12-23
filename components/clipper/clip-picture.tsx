"use client"

import { useState } from "react"
import { cn } from "cn"

import { shapeClipAction, type ClipResult } from "@/app/studio/clipper/actions"
import { CheckIcon, FrameUprightIcon, FrameUprightWholeIcon, FrameWideIcon, type Icon } from "@/components/icons"
import { SHAPE_HINTS, SHAPE_NAMES, SHAPES, tidyFocus, tidySpread, type ClipView, type Framing, type Shape } from "@/lib/clipper/rules"

/* How a clip's picture is shaped: one of three shapes, each shown as a
   small drawing of the screen it gives. An upright, cropped clip is then
   framed with two sliders: one moves its window across the picture, the
   other widens it when the window is too narrow for what matters. The
   video on the page shows the frame as a slider is dragged. */

const DRAWINGS: Record<Shape, Icon> = {
  "upright-crop": FrameUprightIcon,
  "upright-blur": FrameUprightWholeIcon,
  wide: FrameWideIcon,
}

export function ClipPicture({
  clip,
  disabled,
  save,
  onFrame,
}: {
  clip: ClipView
  disabled: boolean
  /** Keeps a change to the clip, showing what it makes of the clip meanwhile; answers whether it was kept. */
  save: (change: () => Promise<ClipResult>, hoped?: Partial<ClipView>) => Promise<boolean>
  /** Shows where the crop falls on the video: the framing while a slider is being dragged, or null for the clip's own. */
  onFrame: (at: Framing | null) => void
}) {
  // The framing while a slider is held; the clip's own once it is let go and kept.
  const [dragged, setDragged] = useState<Framing | null>(null)
  const own = { focus: clip.focus, spread: clip.spread }
  const framing = dragged ?? own

  function shape(to: Shape, at: Framing) {
    // Shown at once, as the studio will keep it: a shape that does not crop has no framing of its own.
    void save(() => shapeClipAction(clip.id, to, at.focus, at.spread), {
      shape: to,
      focus: tidyFocus(to, at.focus),
      spread: tidySpread(to, at.spread),
    })
    setDragged(null)
    onFrame(null)
  }

  function slide(to: Framing) {
    setDragged(to)
    onFrame(to)
  }

  function letGo() {
    // Letting go is heard more than once (the pointer, then the slider losing its place): the first is the one that keeps.
    if (!dragged || disabled) return
    if (dragged.focus !== clip.focus || dragged.spread !== clip.spread) shape("upright-crop", dragged)
    else setDragged(null)
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-3" disabled={disabled}>
      <legend className="sr-only">The picture of {clip.title}</legend>
      <div className="grid grid-cols-1 gap-2 @sm:grid-cols-3">
        {SHAPES.map((option) => {
          const Drawing = DRAWINGS[option]
          const chosen = clip.shape === option
          return (
            <label
              key={option}
              className={cn(
                "relative flex cursor-pointer items-center gap-3 rounded-md border p-2.5 text-xs has-focus-visible:ring-1 has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:opacity-50 @sm:flex-col @sm:items-start @sm:gap-2",
                chosen ? "border-primary bg-primary/10" : "hover:bg-muted",
              )}
            >
              <input type="radio" name={`shape-${clip.id}`} className="sr-only" checked={chosen} onChange={() => shape(option, own)} />
              <Drawing aria-hidden className={cn("size-6 shrink-0", chosen ? "text-primary" : "text-muted-foreground")} />
              <span className="flex min-w-0 flex-col gap-0.5 pr-4 @sm:pr-0">
                <span className="font-medium">{SHAPE_NAMES[option]}</span>
                <span className="text-muted-foreground">{SHAPE_HINTS[option]}</span>
              </span>
              {/* The chosen shape is marked by more than its colour. */}
              {chosen ? <CheckIcon aria-hidden className="absolute top-2.5 right-2.5 size-3.5 text-primary" /> : null}
            </label>
          )
        })}
      </div>
      {clip.shape === "upright-crop" ? (
        <div className="flex flex-col gap-2">
          <Slider
            from="Left"
            to="Right"
            label={`Which part of the picture ${clip.title} shows`}
            value={framing.focus}
            // A window as wide as the picture has nowhere to move.
            disabled={framing.spread >= 100}
            onTouch={() => onFrame(null)}
            onSlide={(focus) => slide({ ...framing, focus })}
            onLetGo={letGo}
          />
          <Slider
            from="Closer"
            to="Wider"
            label={`How much of the picture ${clip.title} shows`}
            value={framing.spread}
            onTouch={() => onFrame(null)}
            onSlide={(spread) => slide({ ...framing, spread })}
            onLetGo={letGo}
          />
          <p className="text-xs text-pretty text-muted-foreground">
            {framing.spread > 0
              ? "A wider picture does not fill an upright clip: it sits on a blurred copy of itself, above and below."
              : "The frame on the video shows what the clip keeps. If what matters does not fit, make it wider."}
          </p>
        </div>
      ) : null}
    </fieldset>
  )
}

/* One of the two sliders that frame an upright crop. The video shows the
   frame as it is dragged; it is kept when the slider is let go. */
function Slider({
  from,
  to,
  label,
  value,
  disabled = false,
  onTouch,
  onSlide,
  onLetGo,
}: {
  from: string
  to: string
  label: string
  value: number
  disabled?: boolean
  onTouch: () => void
  onSlide: (value: number) => void
  onLetGo: () => void
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="w-10 shrink-0">{from}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        disabled={disabled}
        aria-label={label}
        className="h-6 min-w-0 flex-1 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
        onFocus={onTouch}
        onChange={(event) => onSlide(Number(event.target.value))}
        onPointerUp={onLetGo}
        onKeyUp={onLetGo}
        onBlur={onLetGo}
      />
      <span className="w-10 shrink-0 text-right">{to}</span>
    </label>
  )
}
