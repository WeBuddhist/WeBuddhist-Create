/* How the pages of a storybook are turned: which leaf is in the air, how far
   over it is, and the shape of the paper on the way. Nothing here knows the
   page it is drawn on (turning-book.tsx does that), so it can be tested.

   A book has places: 0 is the book closed, its cover up; then each opening;
   and the last is the book closed again, on its back cover. A leaf in the
   air lies between two of them, `low` and the one after it, and
   `progress` says how far over it is: 0 lies at `low`, 1 at the next. So
   turning back is the same leaf going the other way, and a leaf can be
   caught or sent back wherever it is. */

/* How a leaf moves. Over the spine of the open book: a page, or a cover
   with the page that is on the inside of it, which is stiff. Where one page
   is seen at a time, over its left edge and off the screen: a sheet, or the
   cover as a lid. */
export type LeafKind = "leaf" | "board" | "sheet" | "lid"

/** Which of them lifts from `low`, in a book whose last place is `last`. */
export function kindOf(low: number, last: number, narrow: boolean): LeafKind {
  if (narrow) return low === 0 ? "lid" : "sheet"
  return low === 0 || low === last - 1 ? "board" : "leaf"
}

/** How far a leaf goes round, in radians. Those turned over the left edge are out of sight well before they would lie flat. */
export const FAR: Record<LeafKind, number> = { leaf: Math.PI, board: Math.PI, sheet: 2.1, lid: 2.1 }

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/* The angle of each strip of a leaf, from the hinge out. Paper lifted at
   its free edge comes up there first, and lands there last, so the outer
   strips are ahead to begin with and behind at the end; at speed (`flex`,
   in turns a second) the air holds them back. */
export function anglesOf(kind: LeafKind, progress: number, flex: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    const out = (index + 0.5) / count - 0.5
    if (kind === "board" || kind === "lid") return FAR[kind] * progress
    if (kind === "sheet") return Math.max(0, FAR.sheet * progress + Math.sin(Math.PI * progress) * 0.9 * out)
    return clamp(Math.PI * progress + (Math.sin(2 * Math.PI * progress) * 0.95 - flex * 0.3) * out, 0, Math.PI)
  })
}

/** Slow at both ends. How a closed book, one page wide, makes room as it opens to two. */
export const ease = (progress: number) => progress * progress * (3 - 2 * progress)

/* Where a point of the leaf is across the screen, for one held at 1 from
   the hinge: 1 flat on the right. `slide` is how far the whole book moves
   to the right while this leaf goes over, in the same measure. */
export const acrossAt = (kind: LeafKind, progress: number, slide = 0) => Math.cos(FAR[kind] * progress) + slide * ease(progress)

/** The other way round: how far over a leaf is whose point has been brought there by hand. */
export function progressAt(kind: LeafKind, across: number, slide = 0): number {
  if (slide === 0) return clamp(Math.acos(clamp(across, -1, 1)) / FAR[kind], 0, 1)
  let [low, high] = [0, 1]
  for (let step = 0; step < 20; step++) {
    const middle = (low + high) / 2
    if (acrossAt(kind, middle, slide) > across) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/** One step of a spring that does not overshoot, from `at` moving at `speed`, towards `goal`. */
export function spring(at: number, speed: number, goal: number, omega: number, seconds: number): [number, number] {
  const off = at - goal
  const pull = speed + omega * off
  const fade = Math.exp(-omega * seconds)
  return [goal + (off + pull * seconds) * fade, (speed - omega * pull * seconds) * fade]
}

/** How quickly the spring answers. */
const PACES = { turn: 8.5, slow: 6.5, hurry: 16 } as const
export type Pace = "turn" | "slow"
/** The seconds over which a leaf sent off from rest is taken up to speed. */
const RAMP = 0.12
/** As good as there, in progress. */
const REST = 0.006
/** How far ahead, in seconds, a leaf let go of is thought to fly. */
const THROW = 0.18

export type Standing = {
  /** Where the book lies open, or did before the leaf now in the air was lifted. */
  place: number
  /** Where it is going. */
  wanted: number
  /** The place the leaf in the air lifts from; null when none is. */
  low: number | null
}

export class PageTurner {
  private standing: Standing = { place: 0, wanted: 0, low: null }
  private listeners = new Set<() => void>()
  private paint: ((progress: number, flex: number) => void) | null = null
  private last: number
  private calm = false
  private pace: Pace = "turn"
  private held = false
  private progress = 0
  private speed = 0
  private flex = 0
  private goal = 0
  private frame: number | null = null
  private then = 0

  constructor(last: number) {
    this.last = last
  }

  read = () => this.standing
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** `last` is the last place there is; `calm` is for someone who asked for less motion: the pages change without turning. */
  configure({ last, calm }: { last: number; calm: boolean }) {
    this.last = last
    this.calm = calm
    if (this.standing.place > last || this.standing.wanted > last || (this.standing.low ?? 0) >= Math.max(last, 1)) {
      const place = Math.min(this.standing.place, last)
      this.halt()
      this.stand({ place, wanted: place, low: null })
    }
  }

  /** Who draws the leaf in the air. Told at once where it is. */
  attach(paint: (progress: number, flex: number) => void) {
    this.paint = paint
    paint(this.progress, this.flex)
    return () => {
      if (this.paint === paint) this.paint = null
    }
  }

  /** Stops everything, for a book that is leaving the page. */
  halt() {
    if (this.frame !== null) cancelAnimationFrame(this.frame)
    this.frame = null
    this.held = false
  }

  /* Turns to a place, a leaf at a time. Asked again while one is in the
     air, that leaf hurries, or comes back, and the rest follow. */
  goTo(place: number, pace: Pace = "turn") {
    const wanted = clamp(place, 0, this.last)
    if (this.held || wanted === this.standing.wanted) return
    this.pace = pace
    if (this.calm) return this.stand({ place: wanted, wanted, low: null })
    this.stand({ ...this.standing, wanted })
    this.go()
  }

  /** Takes hold of the leaf in the air, or lifts the next (1) or the one before (-1). Gives how far over it is, or null where there is none. */
  take(direction: 1 | -1): number | null {
    const { place, low } = this.standing
    if (low === null) {
      if (direction === 1 ? place >= this.last : place <= 0) return null
      this.lift(direction)
    }
    this.held = true
    this.run()
    return this.progress
  }

  drag(progress: number) {
    if (this.held) this.progress = clamp(progress, 0, 1)
  }

  /** Lets go of the leaf, moving at `speed` turns a second. It falls to the side it was going to. */
  release(speed: number) {
    const { low } = this.standing
    if (!this.held || low === null) return
    this.held = false
    this.pace = "turn"
    this.speed = clamp(speed, -6, 6)
    const over = this.progress + this.speed * THROW > 0.5 ? 1 : 0
    this.goal = over
    this.stand({ ...this.standing, wanted: low + over })
    if (this.calm) this.land(over)
    else this.run()
  }

  private stand(standing: Standing) {
    this.standing = standing
    for (const listener of [...this.listeners]) listener()
  }

  private lift(direction: 1 | -1) {
    this.progress = direction === 1 ? 0 : 1
    this.goal = this.progress
    this.speed = 0
    this.flex = 0
    this.stand({ ...this.standing, low: direction === 1 ? this.standing.place : this.standing.place - 1 })
  }

  private go() {
    const { place, wanted, low } = this.standing
    if (low === null) {
      if (wanted === place) return
      this.lift(wanted > place ? 1 : -1)
    }
    this.run()
  }

  private run() {
    if (this.frame !== null) return
    this.then = performance.now()
    this.frame = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    this.frame = null
    const { low, wanted } = this.standing
    if (low === null) return
    // A frame that took long moves the leaf on a little, not all the way it missed.
    const seconds = clamp((now - this.then) / 1000, 0, 1 / 30)
    this.then = now
    const target = wanted > low ? 1 : 0
    if (!this.held) {
      const hurry = Math.abs(wanted - (low + target)) > 0
      this.goal = hurry ? target : this.goal + (target - this.goal) * (1 - Math.exp(-seconds / RAMP))
      ;[this.progress, this.speed] = spring(this.progress, this.speed, this.goal, hurry ? PACES.hurry : PACES[this.pace], seconds)
    }
    const bent = this.held ? 0 : this.speed
    this.flex += (bent - this.flex) * (1 - Math.exp(-seconds / 0.06))
    const there = !this.held && Math.abs(target - this.progress) < REST
    const past = !this.held && (target === 1 ? this.progress > 1 : this.progress < 0)
    if (there || past) return this.land(target)
    this.progress = clamp(this.progress, 0, 1)
    this.paint?.(this.progress, this.flex)
    this.frame = requestAnimationFrame(this.tick)
  }

  private land(over: 0 | 1) {
    if (this.frame !== null) cancelAnimationFrame(this.frame)
    this.frame = null
    this.progress = over
    this.paint?.(over, 0)
    const place = (this.standing.low ?? 0) + over
    this.stand({ ...this.standing, place, low: null })
    this.go()
  }
}
