"use client"

import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { ImagesIcon } from "@/components/icons"
import { LocalTime } from "@/components/local-time"
import { MediaThumb } from "@/components/publish/media-thumb"
import { NetworkIcon } from "@/components/publish/network-icon"
import { PostStatusBadge, useStatusLabels } from "@/components/publish/status"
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
   nothing else.

   Everything else about the post is one quieter group at the foot, set
   twice as far from the words as its own rows are from each other: where
   the post goes, then how it stands and when. The words are the only thing
   drawn in full ink; the foot is muted, and only a post that needs
   attention is coloured. */
function PostCard({ post: initial, workerOn }: { post: PostView; workerOn: boolean }) {
  const t = useTranslations("publish.postGrid")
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
        className="flex min-w-0 flex-1 flex-col gap-4 rounded-lg border p-4 -outline-offset-2 outline-primary transition-colors duration-150 hover:border-foreground/15 hover:bg-muted/50 focus-visible:outline-2"
      >
        <div className="flex min-h-15 items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm break-words text-pretty">
            {title ? <p className="line-clamp-2 font-medium">{title}</p> : null}
            {text ? (
              <p className={cn(title ? "line-clamp-1 text-muted-foreground" : "line-clamp-3")}>{text}</p>
            ) : title ? null : (
              <p className="text-muted-foreground">{post.media.length > 0 ? t("noText") : t("emptyDraft")}</p>
            )}
          </div>
          {post.media[0] ? <MediaThumb media={post.media[0]} className="size-15 shrink-0" /> : null}
        </div>
        <div className="mt-auto flex flex-col gap-2 text-xs text-muted-foreground">
          {post.targets.length > 0 ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {post.targets.map((target) => (
                <TargetCell key={target.id} target={target} settled={settled} />
              ))}
            </span>
          ) : null}
          {/* As tall as the status even before the browser has written the time, so the card does not jump. */}
          <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <PostStatusBadge status={post.status} />
            <span className="flex items-center gap-3 tabular-nums">
              {post.media.length > 1 ? (
                <span className="flex items-center gap-1">
                  <ImagesIcon aria-hidden className="size-3.5" />
                  {t.rich("files", { count: post.media.length, hidden: (chunks) => <span className="sr-only">{chunks}</span> })}
                </span>
              ) : null}
              {post.status === "scheduled" && post.scheduledAt ? (
                <span>{t.rich("goesOut", { time: () => <LocalTime iso={post.scheduledAt!} /> })}</span>
              ) : (
                <LocalTime iso={post.updatedAt} />
              )}
            </span>
          </div>
        </div>
      </Link>
    </li>
  )
}

/** The title a post was given for a network that has one (NetworkRules.options), or nothing. */
function titleOf(target: TargetView) {
  return typeof target.options.title === "string" ? target.options.title.trim() : ""
}

/* Where a post goes: the network's mark in its own colour and the
   network's name, not the account's, as plain words. Not a pill: a pill
   here would look like the row of filters above the grid, which can be
   pressed, and this cannot. The mark is greyed and the name underlined
   with dashes only where disconnecting the account also unlinked the post
   from it (NetworkRules.forgetsOnDisconnect: YouTube). Elsewhere a
   disconnected account is only signed out, and signing in again finds the
   post still linked, so the cell keeps its colour. How the post went
   there, once it has been sent, is said to a screen reader and the
   pointer; the post's own page shows it. Each way of saying it is one
   message, the name first and the rest for the screen reader alone. */
function TargetCell({ target, settled }: { target: TargetView; settled: boolean }) {
  const t = useTranslations("publish.postGrid.target")
  const labels = useStatusLabels()
  const name = networkName(target.network)
  const gone = !target.accountConnected
  const unlinked = gone && getRules(target.network)?.forgetsOnDisconnect === true
  const more = gone ? (settled ? "goneSettled" : "gone") : settled ? "settled" : null
  const status = labels.target(target.status)
  return (
    <span
      title={more ? t.markup(more, { name, status, hidden: (chunks) => chunks }) : name}
      className={cn("flex items-center gap-1.5 whitespace-nowrap", unlinked && "underline decoration-dashed underline-offset-2")}
    >
      <NetworkIcon network={target.network} muted={unlinked} className="size-3.5" />
      {more ? t.rich(more, { name, status, hidden: (chunks) => <span className="sr-only">{chunks}</span> }) : name}
    </span>
  )
}
