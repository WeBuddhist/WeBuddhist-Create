import { useId } from "react"

import type { Icon } from "@/components/icons"
import { BRAND_BOX } from "@/components/icons/brands"

/* Each network's own colour, by its id in lib/publish/registry.ts. Threads'
   mark is black, so it takes the page's ink; WeBuddhist Studio's is the
   studio's own primary colour. A network without a colour here takes the
   colour of the text around it. */
const colors: Record<string, string> = {
  studio: "var(--primary)",
  facebook: "#0866FF",
  threads: "var(--foreground)",
  youtube: "#FF0000",
  linkedin: "#0A66C2",
  bluesky: "#1185FE",
}

/** Instagram has no single colour: its mark is this sweep, from the bottom
    left corner to the top right. */
const INSTAGRAM = ["#FFD600", "#FF7A00", "#FF0069", "#D300C5", "#7638FA"]

/**
 * A network's mark in the network's own colour.
 *
 * `muted` drops the colour, for an account that is no longer connected: the
 * mark then takes the colour of the text around it.
 *
 * Decorative: whoever shows it says the network's name beside it.
 */
export function BrandMark({ network, icon: Mark, muted, className }: { network: string; icon: Icon; muted?: boolean; className?: string }) {
  const gradient = useId()

  if (muted) return <Mark aria-hidden className={className} />

  if (network === "instagram") {
    return (
      <Mark aria-hidden className={className} fill={`url(#${gradient})`}>
        <defs>
          {/* Across the mark's own box, corner to corner, a little in from its edges. */}
          <linearGradient
            id={gradient}
            gradientUnits="userSpaceOnUse"
            x1={BRAND_BOX / 8}
            y1={BRAND_BOX - BRAND_BOX / 8}
            x2={BRAND_BOX - BRAND_BOX / 8}
            y2={BRAND_BOX / 8}
          >
            {INSTAGRAM.map((color, index) => (
              <stop key={color} offset={index / (INSTAGRAM.length - 1)} stopColor={color} />
            ))}
          </linearGradient>
        </defs>
      </Mark>
    )
  }

  return <Mark aria-hidden className={className} style={{ color: colors[network] }} />
}
