import { GlobeIcon } from "@/components/icons"
import { BrandMark } from "@/components/publish/network-brand"
import { networkIcons } from "@/components/publish/network-icon"
import { cn } from "@/lib/utils"

/* A network's mark at whatever size its user gives it: the same marks as
   NetworkIcon (network-icon.tsx), which is always the size of a line of
   text. The colour comes from network-brand.tsx either way. */

/** Decorative: whoever shows it says the network's name beside it, in
    sight or for a screen reader. `muted` greys it, for an account that is
    no longer connected. */
export function NetworkMark({ network, muted, className }: { network: string; muted?: boolean; className?: string }) {
  return (
    <BrandMark
      network={network}
      icon={networkIcons[network] ?? GlobeIcon}
      muted={muted}
      className={cn("shrink-0", muted && "text-muted-foreground opacity-60", className)}
    />
  )
}
