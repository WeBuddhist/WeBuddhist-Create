"use client"

import { useState } from "react"
import { WarningCircleIcon } from "@phosphor-icons/react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { NetworkIcon } from "@/components/publish/network-icon"
import { NetworkPanel } from "@/components/publish/network-panel"
import type { MediaView } from "@/lib/media-rules"
import type { Issue, NetworkRules } from "@/lib/publish/types"
import type { AccountView } from "@/lib/social-accounts"

/** One network among the chosen accounts, with what it makes of the draft. */
export type NetworkDraft = {
  id: string
  rules: NetworkRules
  /** Its settings, defaults filled in. */
  settings: Record<string, unknown>
  /** Its own text; null when it uses the post's. */
  own: string | null
  issues: Issue[]
  /** True when one of the issues stops the post going out. */
  blocked: boolean
}

type Props = {
  networks: NetworkDraft[]
  /** The accounts ticked, across every network. */
  chosen: AccountView[]
  body: string
  media: MediaView[]
  /** False while the creator has connected nothing: the empty note says so. */
  hasAccounts: boolean
  onOverride: (network: string, text: string | null) => void
  onOption: (network: string, name: string, value: string) => void
}

/* Beside the draft: one tab per network it is going to, under its own
   mark, each with its preview, its own wording and settings, and what it
   will not accept. A tab whose network refuses the draft is marked. Side
   by side, it starts level with the draft's box, not its label: the top
   padding is the "Post" label's line (text-xs, leading-snug) and the gap
   under it (Field's gap-2). */
export function NetworkTabs({ networks, chosen, body, media, hasAccounts, onOverride, onOption }: Props) {
  const [tab, setTab] = useState<string | null>(null)
  // The tab last picked, while its network is still chosen; otherwise the first.
  const active = networks.some((network) => network.id === tab) ? tab : networks[0]?.id

  return (
    <aside
      aria-label="How it will look on each network"
      className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-6 lg:pt-[calc(var(--text-xs)*var(--leading-snug)+var(--spacing)*2)]"
    >
      {networks.length === 0 ? (
        <p className="border border-dashed p-4 text-sm text-muted-foreground">
          {hasAccounts ? "Choose an account and" : "Once an account is connected and chosen"} its network appears here: a preview, its own
          wording if it needs one, and anything it will not accept.
        </p>
      ) : (
        <Tabs value={active} onValueChange={(value) => setTab(String(value))}>
          <TabsList className="w-full">
            {networks.map(({ id, rules, blocked }) => (
              <TabsTrigger key={id} value={id}>
                <NetworkIcon network={id} />
                {rules.name}
                {blocked ? (
                  <>
                    <WarningCircleIcon aria-hidden weight="fill" className="size-3.5 text-destructive" />
                    <span className="sr-only">has a problem</span>
                  </>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
          {networks.map(({ id, rules, settings, own, issues }) => (
            <TabsContent key={id} value={id} className="pt-3">
              <NetworkPanel
                rules={rules}
                accounts={chosen.filter((account) => account.network === id)}
                body={body}
                override={own}
                options={settings}
                media={media}
                issues={issues}
                onOverride={(text) => onOverride(id, text)}
                onOption={(name, value) => onOption(id, name, value)}
              />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </aside>
  )
}
