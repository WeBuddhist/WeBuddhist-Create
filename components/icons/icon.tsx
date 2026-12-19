import type { ReactElement, SVGProps } from "react"

/* The studio's icons are its own: drawn by `npm run icons` in the manner
   of an oil pastel on paper (scripts/icons), each a single filled outline
   that takes the colour of the text around it. An icon is as wide as its
   text is tall unless a class or a width says otherwise, and it has no
   state of its own, so the same one serves a server component and a
   client component alike.

   An icon says nothing to a screen reader by itself: where it is only
   decoration its user marks it aria-hidden, as with any picture. */

export type IconProps = SVGProps<SVGSVGElement>
export type Icon = (props: IconProps) => ReactElement

/** An icon from the outline the crayon hand drew for it, in a box of 480 by 480 unless `box` says otherwise. */
export function drawn(d: string, { children, ...props }: IconProps, box = 480) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${box} ${box}`} width="1em" height="1em" fill="currentColor" {...props}>
      {children}
      <path d={d} />
    </svg>
  )
}
