"use client"

import { useFormatter, useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { ArrowRightIcon, CaretDownIcon, WarningCircleIcon } from "@/components/icons"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { LocalTime } from "@/components/local-time"
import { MediaThumb } from "@/components/publish/media-thumb"
import { NetworkMark } from "@/components/publish/network-mark"
import { useStatusLabels } from "@/components/publish/status-labels"
import type { PostView } from "@/lib/posts"
import { networkName } from "@/lib/publish/registry"
import { cn } from "@/lib/utils"

/* The posts that did not reach every account, at the top of the studio's
   home across from the welcome. Only shown when there are some: a button
   with the count, which opens the latest few as a list, and a way to the
   whole list in the gallery. Each row opens the post. */

const ALL = "/studio/publish/gallery?show=failed"

type Props = {
  /** The latest few, newest change first. */
  posts: PostView[]
  /** How many there are in all; the rest are in the gallery. */
  total: number
}

export function AttentionMenu({ posts, total }: Props) {
  const t = useTranslations("studio.attention")
  const format = useFormatter()
  if (posts.length === 0) return null
  const more = total - posts.length
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("label", { count: total })}
        className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 pr-2 pl-2.5 text-xs font-medium text-destructive outline-offset-2 outline-primary transition-colors duration-150 hover:bg-destructive/20 focus-visible:outline-2 data-popup-open:bg-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30"
      >
        <WarningCircleIcon aria-hidden className="size-4" />
        {t("button")}
        <span aria-hidden className="tabular-nums">
          {format.number(total)}
        </span>
        <CaretDownIcon aria-hidden className="size-3.5 opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-96 max-w-[calc(100vw-2.5rem)]">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 py-2.5 text-destructive">{t("heading", { count: total })}</DropdownMenuLabel>
          <DropdownMenuSeparator className="mx-0" />
          {posts.map((post) => (
            <Row key={post.id} post={post} />
          ))}
          <DropdownMenuSeparator className="mx-0" />
          <DropdownMenuLinkItem render={<Link href={ALL} />} className="justify-between px-3 py-2.5 text-muted-foreground">
            {t("seeAll", { more: Math.max(more, 0) })}
            <ArrowRightIcon aria-hidden className="size-3.5" />
          </DropdownMenuLinkItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/* One post: its words on a line, the networks' marks, what went wrong and
   when; its first file as a small picture at the end. The same row as the
   desk's (publish-desk.tsx), as a menu item. */
function Row({ post }: { post: PostView }) {
  const t = useTranslations("studio.attention")
  const labels = useStatusLabels()
  const title = post.targets.map((target) => (typeof target.options.title === "string" ? target.options.title.trim() : "")).find(Boolean)
  const text = title || post.body.trim() || post.targets.find((target) => target.bodyOverride?.trim())?.bodyOverride?.trim() || ""
  // One mark per network, not per account: a post to two Facebook pages is still one Facebook post.
  const networks = [...new Set(post.targets.map((target) => target.network))]
  return (
    <DropdownMenuLinkItem render={<Link href={`/studio/publish/${post.id}`} />} className="items-center gap-3 px-3 py-2.5">
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className={cn("truncate text-sm", !text && "text-muted-foreground")}>
          {text || (post.media.length > 0 ? t("noText") : t("emptyDraft"))}
        </span>
        <span className="flex min-h-4 items-center gap-2 text-xs text-muted-foreground tabular-nums">
          {networks.length > 0 ? (
            <span className="flex items-center gap-1">
              {networks.map((network) => (
                <span key={network} className="flex">
                  <NetworkMark network={network} className="size-3.5" />
                  <span className="sr-only">{networkName(network)}</span>
                </span>
              ))}
            </span>
          ) : null}
          <span>
            {labels.post(post.status)} · <LocalTime iso={post.updatedAt} />
          </span>
        </span>
      </span>
      {post.media[0] ? <MediaThumb media={post.media[0]} className="size-10 shrink-0" /> : null}
    </DropdownMenuLinkItem>
  )
}
