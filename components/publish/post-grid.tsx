"use client"

import Link from "next/link"

import { ImagesIcon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { LocalTime } from "@/components/local-time"
import { MediaThumb } from "@/components/publish/media-thumb"
import { NetworkIcon } from "@/components/publish/network-icon"
import { PostStatusBadge, targetStatusLabel } from "@/components/publish/status"
import { usePostStatus } from "@/components/publish/use-post-status"
import type { PostView, TargetView } from "@/lib/posts"
import { getRules, networkName } from "@/lib/publish/registry"
import { cn } from "@/lib/utils"

/* The posts as cards, as many across as fit: a card never gets narrower
   than its words can be read at, and a phone gets one column. The skeleton
   on the gallery's page lays itself out the same way. */
export function PostGrid({ posts, workerOn }: { posts: PostView[]; workerOn: boolean }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-3">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} workerOn={workerOn} />
      ))}
    </ul>
  )
}

/* One post in the grid. A post that is being published keeps itself
   current, so the grid can be left open and watched.

   Most posts are words alone, so a card is built for words: they lead, on
   three lines at most, and the space for three is kept even when there are
   fewer, which makes every card the same height. A post's first file is a
   small picture beside them, no taller than those lines, so it changes
   nothing else. Under that, where the post goes; and on the bottom edge,
   how it stands and when. */
function PostCard({ post: initial, workerOn }: { post: PostView; workerOn: boolean }) {
  const { post } = usePostStatus(initial, workerOn)
  // A post with a title (a YouTube video) is known by it; its text is the description under it.
  const titled = post.targets.find((target) => titleOf(target) !== "")
  const title = titled ? titleOf(titled) : ""
  const text = post.body.trim() || titled?.bodyOverride?.trim() || ""
  const settled = post.status !== "draft" && post.status !== "scheduled"
  return (
    <li className="flex min-w-0">
      <Link
        href={`/studio/publish/${post.id}`}
        className="flex min-w-0 flex-1 flex-col gap-3 rounded-lg border p-4 -outline-offset-2 outline-primary hover:bg-muted/50 focus-visible:outline-2"
      >
        <div className="flex min-h-15 items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm break-words">
            {title ? <p className="line-clamp-2 font-medium">{title}</p> : null}
            {text ? (
              <p className={cn(title ? "line-clamp-1 text-muted-foreground" : "line-clamp-3")}>{text}</p>
            ) : title ? null : (
              <p className="text-muted-foreground">{post.media.length > 0 ? "No text" : "Empty draft"}</p>
            )}
          </div>
          {post.media[0] ? <MediaThumb media={post.media[0]} className="size-15 shrink-0" /> : null}
        </div>
        {post.targets.length > 0 ? (
          <span className="flex flex-wrap items-center gap-1.5">
            {post.targets.map((target) => (
              <TargetCell key={target.id} target={target} settled={settled} />
            ))}
          </span>
        ) : null}
        {/* As tall as the status even before the browser has written the time, so the card does not jump. */}
        <div className="mt-auto flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <PostStatusBadge status={post.status} />
          <span className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
            {post.media.length > 1 ? (
              <span className="flex items-center gap-1">
                <ImagesIcon aria-hidden className="size-3.5" />
                {post.media.length}
                <span className="sr-only">files</span>
              </span>
            ) : null}
            {post.status === "scheduled" && post.scheduledAt ? (
              <span>
                Goes out <LocalTime iso={post.scheduledAt} />
              </span>
            ) : (
              <LocalTime iso={post.updatedAt} />
            )}
          </span>
        </div>
      </Link>
    </li>
  )
}

/** The title a post was given for a network that has one (NetworkRules.options), or nothing. */
function titleOf(target: TargetView) {
  return typeof target.options.title === "string" ? target.options.title.trim() : ""
}

/* Where a post goes: a cell with the network's mark and name, not the
   account's. The cell is greyed and its edge dashed only where
   disconnecting the account also unlinked the post from it
   (NetworkRules.forgetsOnDisconnect: YouTube). Elsewhere a disconnected
   account is only signed out, and signing in again finds the post still
   linked, so the cell keeps its colour. How the post went there, once it
   has been sent, is said to a screen reader and the pointer; the post's
   own page shows it. */
function TargetCell({ target, settled }: { target: TargetView; settled: boolean }) {
  const name = networkName(target.network)
  const gone = !target.accountConnected
  const unlinked = gone && getRules(target.network)?.forgetsOnDisconnect === true
  const more = (gone ? " (disconnected)" : "") + (settled ? `: ${targetStatusLabel(target.status)}` : "")
  return (
    <Badge
      variant="outline"
      title={name + more}
      className={cn("gap-1 bg-background ps-1.5 font-normal [&>svg]:size-3.5!", unlinked && "border-dashed text-muted-foreground")}
    >
      <NetworkIcon network={target.network} muted={unlinked} />
      {name}
      {more ? <span className="sr-only">{more}</span> : null}
    </Badge>
  )
}
