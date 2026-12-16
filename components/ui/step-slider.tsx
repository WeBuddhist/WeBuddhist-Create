"use client"

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type PointerEvent } from "react"
import { Slider as SliderPrimitive } from "@base-ui/react/slider"
import { StarFourIcon } from "@phosphor-icons/react"
import { cn } from "cn"

/* A slider over a few fixed stops, drawn as a pill: a dot for each stop,
   filled up to a round knob.

   Base UI's slider does the choosing: the keyboard, the screen reader, and
   which stop a press or a drag lands on. Its own thumb is here, unseen, for
   exactly that. What is seen is drawn apart from it so that it can move
   well. While a pointer holds the knob, the knob is where the pointer is,
   between stops included. Let go, or moved by the keyboard, it travels to
   its stop on a spring, and carries on from the speed it was let go at.

   The knob's place is one number. At rest CSS works it out from the stop
   (--knob-at, a fraction of the way along), so the first paint is right
   before any script runs and a resize needs no listener. While it moves,
   the script writes --knob-x in pixels over that.

   The last stop is the most there is, and the pill says so: the fill
   warms from red into saffron and each dot in it turns into a star that
   twinkles. The stars come in one after another from the start of the
   pill, and leave together and faster. Someone who asked for less motion
   gets the colour and the stars, still. */

/** The pill's height, which is also the room the knob takes at each end. */
const TRACK = "1.25rem"

/** How far along the knob's left edge is, in a place where 100% is the pill's width. */
const along = (whole: string) => `var(--knob-x, calc(var(--knob-at) * (${whole} - ${TRACK})))`

/** The knob. A translate takes its percentages from the knob itself, so the pill's width comes from the container. */
const KNOB: CSSProperties = { translate: along("100cqw") }

/** The filled part is the whole pill in the fill colour, cut off just past the knob. */
const FILL: CSSProperties = { clipPath: `inset(0 calc(100% - ${TRACK} - ${along("100%")}) 0 0 round 999px)` }

/** The spring a small thing takes: no bounce, and near enough home in 0.3 s. */
const STIFFNESS = (2 * Math.PI) / 0.3

/** Close enough, and slow enough, to call still: a quarter of a pixel, five pixels a second. */
const NEAR = 0.25
const SLOW = 5

/** Where a spring with no bounce is, and how fast it is going, `seconds` after being at `from` with speed `speed`. */
export function settle(from: number, speed: number, to: number, seconds: number): [place: number, speed: number] {
  const away = from - to
  const pull = speed + STIFFNESS * away
  const fade = Math.exp(-STIFFNESS * seconds)
  return [to + (away + pull * seconds) * fade, (pull - STIFFNESS * (away + pull * seconds)) * fade]
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

type Held = {
  /** From the pointer to the knob's left edge: where on the knob it was taken, or half a knob for a press beside it. */
  grip: number
  /** Where the pointer puts the knob. */
  to: number
  /** What is left of the way there after a press beside the knob, and how fast that is closing. */
  gap: number
  closing: number
  /** How fast the pointer is going, and when it last moved. */
  speed: number
  moved: number
}

type Motion = {
  /** Whether the script has the knob (--knob-x is set), or CSS does. */
  live: boolean
  /** The knob's left edge in pixels from the pill's, and its speed. */
  x: number
  speed: number
  held: Held | null
  frame: number
  last: number
}

function useKnob(at: number, disabled: boolean) {
  const pill = useRef<HTMLSpanElement>(null)
  const stop = useRef(at)
  const motion = useRef<Motion>({ live: false, x: 0, speed: 0, held: null, frame: 0, last: 0 })

  const room = (el: HTMLElement) => el.clientWidth - el.clientHeight
  const paint = (el: HTMLElement, m: Motion) => el.style.setProperty("--knob-x", `${clamp(m.x, 0, room(el))}px`)

  function tick(now: number) {
    const m = motion.current
    const el = pill.current
    m.frame = 0
    if (!el) return
    const seconds = clamp((now - m.last) / 1000, 0, 1 / 30)
    m.last = now

    if (m.held) {
      // Pressed beside the knob: it comes to the pointer, while the pointer is free to move.
      const held = m.held
      ;[held.gap, held.closing] = still() ? [0, 0] : settle(held.gap, held.closing, 0, seconds)
      const there = Math.abs(held.gap) < NEAR && Math.abs(held.closing) < SLOW
      if (there) [held.gap, held.closing] = [0, 0]
      m.x = held.to + held.gap
      paint(el, m)
      // From here the knob is the pointer, and each move paints it.
      if (there) return
    } else {
      const home = stop.current * room(el)
      ;[m.x, m.speed] = still() ? [home, 0] : settle(m.x, m.speed, home, seconds)
      if (Math.abs(m.x - home) < NEAR && Math.abs(m.speed) < SLOW) {
        // Home: back to CSS, which keeps it there through a resize.
        el.style.removeProperty("--knob-x")
        Object.assign(m, { live: false, x: home, speed: 0 })
        return
      }
      paint(el, m)
    }
    m.frame = requestAnimationFrame(tick)
  }

  function run() {
    const m = motion.current
    if (m.frame) return
    m.last = performance.now()
    m.frame = requestAnimationFrame(tick)
  }

  // The stop changed. If the knob is at rest it sets off from the stop it was on; if it is held or
  // already on its way, the next frame reads the new stop.
  useLayoutEffect(() => {
    const from = stop.current
    stop.current = at
    const m = motion.current
    const el = pill.current
    if (!el || from === at || m.live) return
    Object.assign(m, { live: true, x: from * room(el), speed: 0 })
    paint(el, m)
    run()
  })

  useEffect(() => {
    const m = motion.current
    return () => cancelAnimationFrame(m.frame)
  }, [])

  function press(event: PointerEvent<HTMLElement>) {
    const el = pill.current
    if (!el || disabled || event.button !== 0) return
    // Every later move and the release come here, wherever the pointer goes.
    event.currentTarget.setPointerCapture(event.pointerId)
    const m = motion.current
    const { left, height } = el.getBoundingClientRect()
    if (!m.live) m.x = stop.current * room(el)
    const pointer = event.clientX - left
    const onKnob = pointer >= m.x && pointer <= m.x + height
    const grip = onKnob ? pointer - m.x : height / 2
    const to = clamp(pointer - grip, 0, room(el))
    m.held = { grip, to, gap: m.x - to, closing: m.speed, speed: 0, moved: event.timeStamp }
    Object.assign(m, { live: true, speed: 0 })
    paint(el, m)
    run()
  }

  function move(event: PointerEvent<HTMLElement>) {
    const m = motion.current
    const el = pill.current
    const held = m.held
    if (!el || !held) return
    const to = clamp(event.clientX - el.getBoundingClientRect().left - held.grip, 0, room(el))
    const seconds = (event.timeStamp - held.moved) / 1000
    if (seconds > 0) held.speed = 0.7 * ((to - held.to) / seconds) + 0.3 * held.speed
    held.to = to
    held.moved = event.timeStamp
    m.x = to + held.gap
    paint(el, m)
  }

  function release(event: PointerEvent<HTMLElement>) {
    const m = motion.current
    const held = m.held
    if (!held) return
    // A pointer that stopped before it let go throws nothing.
    const thrown = event.timeStamp - held.moved > 80 ? 0 : clamp(held.speed, -2000, 2000)
    Object.assign(m, { held: null, x: held.to + held.gap, speed: thrown + held.closing })
    run()
  }

  return { pill, press, move, release }
}

/** Where a stop's dot is centred, in the pill. */
const place = (stop: number, stops: number) => `calc(${TRACK} / 2 + ${stop / Math.max(1, stops - 1)} * (100% - ${TRACK}))`

function Dots({ stops, className }: { stops: number; className: string }) {
  return Array.from({ length: stops }, (_, stop) => (
    <span
      key={stop}
      className={cn("absolute top-1/2 size-[3px] -translate-1/2 rounded-full", className)}
      style={{ left: place(stop, stops) }}
    />
  ))
}

/* A star for each stop the fill covers at the top (the last stop's is under
   the knob, so it has none). They are not alike: each has a size, sits a
   little above or below the line, and twinkles at its own pace from its own
   point in the cycle. */
const STARS = [
  { size: 8, lift: -2, pace: 1.9, from: 0.3 },
  { size: 10, lift: 2, pace: 2.4, from: 1.5 },
  { size: 7, lift: -3, pace: 1.6, from: 0.9 },
  { size: 10, lift: 1, pace: 2.1, from: 0.1 },
  { size: 8, lift: 3, pace: 1.7, from: 1.2 },
  { size: 9, lift: -2, pace: 2.6, from: 0.6 },
  { size: 7, lift: 2, pace: 2.0, from: 1.8 },
]

function Stars({ stops, lit }: { stops: number; lit: boolean }) {
  return Array.from({ length: Math.max(0, stops - 1) }, (_, stop) => {
    const star = STARS[stop % STARS.length]
    return (
      <span
        key={stop}
        className={cn(
          "absolute top-1/2 -translate-1/2 text-primary-foreground opacity-0 transition-[opacity,scale,filter] duration-150 ease-out motion-safe:scale-25 motion-safe:blur-[4px]",
          lit && "opacity-100 duration-300 ease-out-strong motion-safe:scale-100 motion-safe:blur-none",
        )}
        style={{ left: place(stop, stops), marginTop: star.lift, transitionDelay: lit ? `${stop * 40}ms` : undefined }}
      >
        <StarFourIcon
          weight="fill"
          className={cn("block", lit && "motion-safe:animate-twinkle")}
          style={{ width: star.size, height: star.size, animationDuration: `${star.pace}s`, animationDelay: `-${star.from}s` }}
        />
      </span>
    )
  })
}

type StepSliderProps = {
  /** How many stops there are. The value is the number of one of them, from 0. */
  stops: number
  value: number
  onValueChange: (stop: number) => void
  /** What a screen reader says for a stop, in place of its number. */
  getAriaValueText?: (stop: number) => string
  disabled?: boolean
  className?: string
  "aria-label"?: string
  "aria-labelledby"?: string
}

function StepSlider({ stops, value, onValueChange, getAriaValueText, disabled = false, className, ...props }: StepSliderProps) {
  const last = Math.max(1, stops - 1)
  /** At the top stop. */
  const peak = value >= last
  const { pill, press, move, release } = useKnob(clamp(value, 0, last) / last, disabled)

  return (
    <SliderPrimitive.Root
      data-slot="step-slider"
      className={cn("w-full", className)}
      value={value}
      onValueChange={(next) => onValueChange(typeof next === "number" ? next : next[0])}
      min={0}
      max={last}
      step={1}
      disabled={disabled}
      thumbAlignment="edge"
      {...props}
    >
      {/* The pill is 20px tall; the strip above and below it takes a finger too. */}
      <SliderPrimitive.Control
        className="@container relative block h-5 w-full touch-none rounded-full select-none before:absolute before:inset-x-0 before:-inset-y-3 has-focus-visible:ring-2 has-focus-visible:ring-ring/50 has-focus-visible:ring-offset-1 has-focus-visible:ring-offset-background data-disabled:opacity-50"
        onPointerDown={press}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <span
          ref={pill}
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full bg-muted"
          style={{ "--knob-at": clamp(value, 0, last) / last } as CSSProperties}
        >
          <Dots stops={stops} className="bg-muted-foreground/40" />
          <span
            data-slot="step-slider-fill"
            data-peak={peak || undefined}
            className="absolute inset-0 rounded-full bg-primary"
            style={FILL}
          >
            {/* The fill's colour at the top, faded in over the red. A colour only fades; it never springs. */}
            <span
              className={cn(
                "absolute inset-0 rounded-full bg-linear-to-r from-primary to-peak opacity-0 transition-opacity duration-150 ease-out",
                peak && "opacity-100 duration-300",
              )}
            />
            <Dots stops={stops} className={cn("bg-primary-foreground/60 transition-opacity duration-150 ease-out", peak && "opacity-0")} />
            <Stars stops={stops} lit={peak} />
          </span>
          <span data-slot="step-slider-knob" className="absolute top-0 left-0 size-5 p-0.5" style={KNOB}>
            <span className="block size-full rounded-full bg-white shadow-sm ring-1 ring-black/5" />
          </span>
        </span>
        {/* Base UI's thumb, the size of the knob and under the pointer where the knob rests, so a press on the knob is a press on it. */}
        <SliderPrimitive.Thumb
          data-slot="step-slider-thumb"
          getAriaValueText={getAriaValueText ? (_text, stop) => getAriaValueText(stop) : undefined}
          className="size-5 rounded-full"
        />
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { StepSlider }
