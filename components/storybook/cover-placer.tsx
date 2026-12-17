"use client"

import { useId, useRef, type KeyboardEvent, type PointerEvent } from "react"
import { cn } from "cn"

import { CoverView, placed, type Whole } from "@/components/storybook/opening"
import type { MediaView } from "@/lib/media-rules"
import { COVER_LINES, type Cover, type CoverLine, type Place } from "@/lib/storybook/rules"

type Point = Pick<Place, "x" | "y">
type Drag = { line: CoverLine; pointer: number; from: { x: number; y: number }; start: Point; room: Point; now: Point }

/** How near the middle, in pixels, words are drawn to it. */
const NEAR = 7
/** How far a press has to move before it is a drag and not a click. */
const SLOP = 3

const within = (share: number) => Math.max(0, Math.min(100, share))
const tenth = (share: number) => Math.round(share * 10) / 10

/* The cover in the editor: the same cover, whose words can be taken hold of
   and put anywhere on the picture, with a pointer or, once chosen, with the
   arrow keys. While they are dragged only their own element moves; the book
   is changed once, when they are let go, so a drag is one step to undo. */
export function CoverPlacer({
  whole,
  cover,
  picture,
  chosen,
  onChoose,
  onPlace,
  onFit,
}: {
  whole: Whole
  cover: Cover
  picture: MediaView | null
  chosen: CoverLine
  onChoose: (line: CoverLine) => void
  /** `field` names the steps that are one to undo: those of the keyboard. A drag has none. */
  onPlace: (line: CoverLine, point: Point, field: string | null) => void
  onFit: (fit: number) => void
}) {
  const help = useId()
  const drag = useRef<Drag | null>(null)
  const middleX = useRef<HTMLDivElement>(null)
  const middleY = useRef<HTMLDivElement>(null)

  const guide = (point: Point | null) => {
    if (middleX.current) middleX.current.hidden = point?.x !== 50
    if (middleY.current) middleY.current.hidden = point?.y !== 50
  }

  const down = (line: CoverLine) => (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || drag.current) return
    const words = event.currentTarget
    const around = words.offsetParent
    if (!around) return
    words.setPointerCapture(event.pointerId)
    const start = { x: cover.places[line].x, y: cover.places[line].y }
    drag.current = {
      line,
      pointer: event.pointerId,
      from: { x: event.clientX, y: event.clientY },
      start,
      room: { x: around.clientWidth - words.offsetWidth, y: around.clientHeight - words.offsetHeight },
      now: start,
    }
    onChoose(line)
  }

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current
    if (held?.pointer !== event.pointerId) return
    const by = { x: event.clientX - held.from.x, y: event.clientY - held.from.y }
    if (held.now === held.start && Math.hypot(by.x, by.y) < SLOP) return
    const to = (axis: "x" | "y") => {
      const room = held.room[axis]
      // Words as wide as the cover have nowhere to go.
      if (room < 1) return held.start[axis]
      const share = within(held.start[axis] + (by[axis] / room) * 100)
      return (Math.abs(share - 50) / 100) * room < NEAR ? 50 : share
    }
    held.now = { x: to("x"), y: to("y") }
    Object.assign(event.currentTarget.style, placed(held.now))
    guide(held.now)
  }

  const end = (kept: boolean) => (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current
    if (held?.pointer !== event.pointerId) return
    drag.current = null
    guide(null)
    if (held.now === held.start) return
    const point = kept ? { x: tenth(held.now.x), y: tenth(held.now.y) } : held.start
    Object.assign(event.currentTarget.style, placed(point))
    if (kept) onPlace(held.line, point, null)
  }

  const press = (line: CoverLine) => (event: KeyboardEvent) => {
    const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [0, 0]
    if ((x === 0 && y === 0) || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    const step = event.shiftKey ? 10 : 1
    const now = cover.places[line]
    onPlace(line, { x: within(now.x + x * step), y: within(now.y + y * step) }, `place:${line}`)
  }

  return (
    <div className="group/cover relative">
      <CoverView
        whole={whole}
        cover={cover}
        picture={picture}
        onFit={onFit}
        handle={(line) => ({
          role: "button",
          tabIndex: 0,
          "aria-label": `Move the ${COVER_LINES.find(({ key }) => key === line)!.name}`,
          "aria-describedby": help,
          "aria-pressed": chosen === line,
          onFocus: () => onChoose(line),
          onKeyDown: press(line),
          onPointerDown: down(line),
          onPointerMove: move,
          onPointerUp: end(true),
          onPointerCancel: end(false),
          className: cn(
            "cursor-grab touch-none outline-1 outline-transparent select-none active:cursor-grabbing",
            "group-hover/cover:outline-dashed group-hover/cover:outline-foreground/60 dark:group-hover/cover:outline-background/60",
            "focus-visible:outline-2 focus-visible:outline-primary",
            chosen === line && "group-hover/cover:outline-2 group-hover/cover:outline-primary group-hover/cover:outline-solid",
          ),
        })}
      />
      <div ref={middleX} hidden aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-primary" />
      <div ref={middleY} hidden aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-primary" />
      <p id={help} hidden>
        Drag to place it, or use the arrow keys. With Shift it moves further.
      </p>
    </div>
  )
}
