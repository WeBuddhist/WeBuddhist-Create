import type { IconProps } from "@/components/icons"
import { cn } from "@/lib/utils"
import { site } from "@/lib/site"

/* The WeBuddhist mark, drawn rather than loaded: eight circles that all pass
   through the centre, one every eighth of a turn. Each part below is drawn
   once, at the top, and turned into the other seven places. The numbers were
   fitted to the brand's own artwork, so they are measurements, not choices.
   app/icon.svg is the same drawing; change the two together. */

const TURNS = [0, 45, 90, 135, 180, 225, 270, 315]

/** The circle at the top, touching the centre. Its radius is its distance out. */
const CIRCLE = { cy: -182.3, r: 182.3 }

/** The white of one eighth: the sliver along the outer edge of the top
    circle, then the petal where two circles three places apart overlap. */
const WHITE =
  "M-129-311.2A155.2 155.2 0 0 1 129-311.2A182.3 182.3 0 0 0-129-311.2Z" + "M-4.6 11A187.7 187.7 0 0 1 58.1-140.3A187.7 187.7 0 0 1-4.6 11Z"

const turn = (degrees: number) => (degrees ? `rotate(${degrees})` : undefined)

/**
 * Always decorative: the name beside it, or the link's label, says what it is.
 *
 * `brand` is the mark in the primary colour, for the page. `white` is its
 * line work alone, for standing on the primary colour.
 */
export function LogoMark({ tone = "brand", className }: { tone?: "brand" | "white"; className?: string }) {
  return (
    <svg viewBox="-380 -380 760 760" aria-hidden="true" className={cn("size-9 shrink-0 text-primary", className)}>
      {tone === "brand" ? (
        <g fill="currentColor">
          {TURNS.map((degrees) => (
            <circle key={degrees} {...CIRCLE} transform={turn(degrees)} />
          ))}
        </g>
      ) : null}
      <g fill="#fff">
        {TURNS.map((degrees) => (
          <path key={degrees} d={WHITE} transform={turn(degrees)} />
        ))}
      </g>
      <g fill="none" stroke="#fff" strokeWidth={6.6}>
        {TURNS.map((degrees) => (
          <circle key={degrees} {...CIRCLE} transform={turn(degrees)} />
        ))}
      </g>
    </svg>
  )
}

/** The same mark as an icon, for where a network's mark goes (the
    WeBuddhist Studio card and tab): the filled circles take the colour of
    the text around it, or a `style` colour, as any brand mark does. */
export function LogoIcon({ className, ...props }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-380 -380 760 760"
      width="1em"
      height="1em"
      fill="currentColor"
      className={className}
      {...props}
    >
      <g>
        {TURNS.map((degrees) => (
          <circle key={degrees} {...CIRCLE} transform={turn(degrees)} />
        ))}
      </g>
      <g fill="#fff">
        {TURNS.map((degrees) => (
          <path key={degrees} d={WHITE} transform={turn(degrees)} />
        ))}
      </g>
      <g fill="none" stroke="#fff" strokeWidth={6.6}>
        {TURNS.map((degrees) => (
          <circle key={degrees} {...CIRCLE} transform={turn(degrees)} />
        ))}
      </g>
    </svg>
  )
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-sm font-semibold">
      <LogoMark />
      {site.name}
    </span>
  )
}
