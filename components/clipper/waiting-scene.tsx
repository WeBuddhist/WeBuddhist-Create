import { cn } from "cn"

import { parts, size } from "@/components/clipper/waiting-drawn"

/* The drawing a video's page shows while the video waits for its clips
   (components/clipper/waiting.tsx): three small scenes on one stage, one
   for each step, in the crayon hand of the studio's icons. The sound
   comes out of the video; a pencil writes it down on a page; scissors
   cut the film and the chosen pictures are tinted. Only the scene of the
   step under way is shown, and it moves; one fades into the next.

   The parts are drawn by `npm run icons` (scripts/icons/scenes.mjs). How
   they move is in app/globals.css, under "waiting-scene", and they stand
   still where motion is not welcome. The drawing is decoration: the words
   beside it say everything. */

/** How long each bar of sound takes to rise and fall, and how far into that it starts, in seconds: no two keep time. */
const BARS = [
  [parts.bar0, 1.05, 0.2],
  [parts.bar1, 1.3, 0.85],
  [parts.bar2, 0.95, 0.4],
  [parts.bar3, 1.2, 0.05],
  [parts.bar4, 1.1, 0.65],
  [parts.bar5, 1.4, 0.3],
] as const

const on = (shown: boolean) => (shown ? "" : undefined)

export function WaitingScene({
  at,
  className,
}: {
  /** The step under way: 0, 1 or 2. */
  at: 0 | 1 | 2
  className?: string
}) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${size.width} ${size.height}`}
      width={size.width}
      height={size.height}
      fill="currentColor"
      className={cn("waiting-scene h-auto overflow-visible", className)}
    >
      <g data-act data-on={on(at === 0)}>
        <path d={parts.slate} />
        <path d={parts.slateArm} className="scene-arm" />
        {BARS.map(([d, length, into], index) => (
          <path
            key={index}
            d={d}
            className="scene-bar fill-primary"
            style={{ animationDuration: `${length}s`, animationDelay: `-${into}s` }}
          />
        ))}
      </g>
      <g data-act data-on={on(at === 1)}>
        <path d={parts.page} />
        <path d={parts.written0} className="scene-written-0" />
        <path d={parts.written1} className="scene-written-1" />
        <path d={parts.written2} className="scene-written-2" />
        <path d={parts.written3} className="scene-written-3" />
        <g className="scene-pencil">
          <path d={parts.pencil} className="scene-nib fill-primary" />
        </g>
      </g>
      <g data-act data-on={on(at === 2)}>
        <path d={parts.chosen0} className="scene-chosen-0 fill-primary opacity-30" />
        <path d={parts.chosen1} className="scene-chosen-1 fill-primary opacity-30" />
        <path d={parts.film} />
        <g className="scene-scissors fill-primary">
          <path d={parts.bladeA} className="scene-blade-a" />
          <path d={parts.bladeB} className="scene-blade-b" />
        </g>
      </g>
    </svg>
  )
}
