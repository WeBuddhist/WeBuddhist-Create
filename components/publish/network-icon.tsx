import {
  ButterflyIcon,
  FacebookLogoIcon,
  GlobeIcon,
  InstagramLogoIcon,
  LinkedinLogoIcon,
  ThreadsLogoIcon,
  YoutubeLogoIcon,
  type Icon,
} from "@/components/icons"
import { LogoIcon } from "@/components/home/logo"
import { BrandMark } from "@/components/publish/network-brand"
import { cn } from "@/lib/utils"

/* Each network's own mark, by its id in lib/publish/registry.ts. Bluesky's
   is the butterfly; WeBuddhist Studio's is WeBuddhist's own. A network
   without one here gets a globe, so adding a network never breaks a page.
   Its colour comes from network-brand.tsx. */
export const networkIcons: Record<string, Icon> = {
  studio: LogoIcon,
  instagram: InstagramLogoIcon,
  facebook: FacebookLogoIcon,
  threads: ThreadsLogoIcon,
  youtube: YoutubeLogoIcon,
  linkedin: LinkedinLogoIcon,
  bluesky: ButterflyIcon,
}

/** Decorative: whoever shows it says the network's name beside it, in
    sight or for a screen reader. `muted` greys it, for an account that is
    no longer connected. */
export function NetworkIcon({ network, muted, className }: { network: string; muted?: boolean; className?: string }) {
  return (
    <BrandMark
      network={network}
      icon={networkIcons[network] ?? GlobeIcon}
      muted={muted}
      className={cn("size-4 shrink-0", muted && "text-muted-foreground opacity-60", className)}
    />
  )
}
