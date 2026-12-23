import { useId } from "react"

import { SparkleIcon, type IconProps } from "@/components/icons"

/* The mark of credits: the studio's drawn sparkle, filled with the
   spectrum (app/globals.css), saffron at its foot to lotus pink at its
   tip. It is the Credits row's icon in the sidebar
   (components/studio/credits-rows.tsx), and keeps its colours whether or
   not that page is the current one. Decoration, as every icon is: the
   word beside it says what it is.

   The colours run corner to corner, and the star's points stop short of
   the corners, so the first and last colours start in from the ends: all
   five fall on the star, not on the empty paper around it. */

const STOPS = [
  { colour: "var(--spectrum-1)", at: 0.2 },
  { colour: "var(--spectrum-2)", at: 0.35 },
  { colour: "var(--spectrum-3)", at: 0.5 },
  { colour: "var(--spectrum-4)", at: 0.65 },
  { colour: "var(--spectrum-5)", at: 0.8 },
]

export function CreditsMark(props: IconProps) {
  const id = useId()
  return (
    <SparkleIcon fill={`url(#${id})`} {...props}>
      <defs>
        <linearGradient id={id} x1="0" y1="1" x2="1" y2="0">
          {STOPS.map((stop) => (
            <stop key={stop.at} offset={stop.at} style={{ stopColor: stop.colour }} />
          ))}
        </linearGradient>
      </defs>
    </SparkleIcon>
  )
}
