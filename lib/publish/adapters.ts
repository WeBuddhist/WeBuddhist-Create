import "server-only"

import { blueskyAdapter } from "@/lib/publish/networks/bluesky/adapter"
import { facebookAdapter } from "@/lib/publish/networks/facebook/adapter"
import { instagramAdapter } from "@/lib/publish/networks/instagram/adapter"
import { linkedinAdapter } from "@/lib/publish/networks/linkedin/adapter"
import { studioAdapter } from "@/lib/publish/networks/studio/adapter"
import { threadsAdapter } from "@/lib/publish/networks/threads/adapter"
import { youtubeAdapter } from "@/lib/publish/networks/youtube/adapter"
import type { NetworkAdapter } from "@/lib/publish/types"

/* The server half of the registry: how to sign in and post to each network. */
const all: NetworkAdapter[] = [
  studioAdapter,
  instagramAdapter,
  facebookAdapter,
  threadsAdapter,
  youtubeAdapter,
  linkedinAdapter,
  blueskyAdapter,
]

const byId = new Map(all.map((adapter) => [adapter.id, adapter]))

export function getAdapter(network: string): NetworkAdapter | undefined {
  return byId.get(network)
}

/* Whether people can connect and post to this network here: its keys
   are set on this deployment. */
export function isNetworkAvailable(network: string) {
  return byId.get(network)?.isConfigured() ?? false
}

/** The networks that must be asked again about each account on a schedule (NetworkAdapter.recheck). */
export function recheckedNetworks() {
  return all.filter((adapter) => adapter.recheck).map((adapter) => adapter.id)
}

export function availableNetworks() {
  return all.map((adapter) => adapter.id).filter(isNetworkAvailable)
}
