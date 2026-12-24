import { blueskyRules } from "@/lib/publish/networks/bluesky/rules"
import { facebookRules } from "@/lib/publish/networks/facebook/rules"
import { instagramRules } from "@/lib/publish/networks/instagram/rules"
import { linkedinRules } from "@/lib/publish/networks/linkedin/rules"
import { studioRules } from "@/lib/publish/networks/studio/rules"
import { threadsRules } from "@/lib/publish/networks/threads/rules"
import { youtubeRules } from "@/lib/publish/networks/youtube/rules"
import type { NetworkRules } from "@/lib/publish/types"

/* Every network the studio knows, by id, in the order pages list them:
   WeBuddhist's own Studio first, then the social networks. Safe to import
   in the browser: rules only, no adapters (those are in adapters.ts). */
export const allRules: NetworkRules[] = [
  studioRules,
  instagramRules,
  facebookRules,
  threadsRules,
  youtubeRules,
  linkedinRules,
  blueskyRules,
]

const byId = new Map(allRules.map((rules) => [rules.id, rules]))

export function getRules(network: string): NetworkRules | undefined {
  return byId.get(network)
}

export function networkName(network: string) {
  return byId.get(network)?.name ?? network
}
