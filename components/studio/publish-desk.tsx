import type { ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { ArrowRightIcon, CalendarBlankIcon, ImagesIcon, PencilSimpleIcon, type Icon } from "@/components/icons"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { LocalTime } from "@/components/local-time"
import { MediaThumb } from "@/components/publish/media-thumb"
import { NetworkMark } from "@/components/publish/network-mark"
import { hidden } from "@/components/studio/hidden"
import type { PostView } from "@/lib/posts"
import { networkName } from "@/lib/publish/registry"
import { cn } from "@/lib/utils"

/* The desk, under the tools on the studio's home: the posts a creator has
   in hand. What is next on the schedule and what is still a draft; what did
   not reach every account stands at the top of the page instead
   (attention-menu.tsx). Each panel shows a few and leads to the whole list
   in the gallery; a post's row opens the post itself. The lists are short,
   so this is read, not watched: nothing here polls. */

/** How many posts each panel shows. The page asks for this many. */
export const DESK_ROWS = 4

const GALLERY = "/studio/publish/gallery"

type Props = {
  /** The next posts to go out, soonest first. */
  scheduled: PostView[]
  /** The drafts, latest change first. */
  drafts: PostView[]
}

export function PublishDesk({ scheduled, drafts }: Props) {
  const t = useTranslations("studio.publishDesk")
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(20rem,100%),1fr))] gap-4">
      <Panel
        id="desk-scheduled"
        title={t("scheduled.title")}
        count={scheduled.length}
        more={{ href: `${GALLERY}/calendar`, label: t("scheduled.more") }}
        empty={{
          icon: CalendarBlankIcon,
          title: t("scheduled.emptyTitle"),
          text: t("scheduled.emptyText"),
          href: "/studio/publish",
          label: t("scheduled.emptyAction"),
        }}
        posts={scheduled}
        when={(post) => t.rich("scheduled.when", { time: () => <LocalTime iso={post.scheduledAt ?? post.updatedAt} /> })}
      />
      <Panel
        id="desk-drafts"
        title={t("drafts.title")}
        count={drafts.length}
        more={{ href: `${GALLERY}?show=drafts`, label: t("drafts.more") }}
        empty={{
          icon: PencilSimpleIcon,
          title: t("drafts.emptyTitle"),
          text: t("drafts.emptyText"),
          href: "/studio/publish",
          label: t("drafts.emptyAction"),
        }}
        posts={drafts}
        when={(post) => t.rich("drafts.when", { time: () => <LocalTime iso={post.updatedAt} /> })}
      />
    </div>
  )
}

type PanelProps = {
  id: string
  title: string
  /** How many are shown. The whole count is in the gallery, a link away. */
  count: number
  /** To the whole list. */
  more: { href: string; label: string }
  /** What to say, and what to do, when there is none. Left out for a panel that is only shown when there are some. */
  empty?: { icon: Icon; title: string; text: string; href: string; label: string }
  posts: PostView[]
  /** The line under a post's text: when it goes out, or went, or was last touched. */
  when: (post: PostView) => ReactNode
}

function Panel({ id, title, count, more, empty, posts, when }: PanelProps) {
  const t = useTranslations("studio.publishDesk")
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col overflow-hidden rounded-lg border">
      <div className="flex items-center justify-between gap-3 border-b bg-muted/40 px-4 py-2.5">
        <h2 id={id} className="flex items-baseline gap-1.5 text-sm font-medium">
          {title}
          {count > 0 ? (
            <span className="text-xs font-normal text-muted-foreground tabular-nums">{t.rich("shown", { count, hidden })}</span>
          ) : null}
        </h2>
        <Link
          href={more.href}
          className="flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 outline-offset-4 outline-primary hover:text-foreground hover:underline focus-visible:outline-2"
        >
          {more.label}
          <ArrowRightIcon aria-hidden className="size-3.5" />
        </Link>
      </div>
      {posts.length > 0 ? (
        <ul className="flex flex-1 flex-col divide-y">
          {posts.map((post) => (
            <Row key={post.id} post={post} when={when(post)} />
          ))}
        </ul>
      ) : empty ? (
        <Empty className="py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <empty.icon />
            </EmptyMedia>
            <EmptyTitle>{empty.title}</EmptyTitle>
            <EmptyDescription>{empty.text}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              href={empty.href}
              className="flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 outline-offset-4 outline-primary hover:underline focus-visible:outline-2"
            >
              {empty.label}
              <ArrowRightIcon aria-hidden className="size-4" />
            </Link>
          </EmptyContent>
        </Empty>
      ) : null}
    </section>
  )
}

/* One post: its words on a line, where it goes as the networks' marks,
   and the time; its first file as a small picture at the end. The whole
   row opens the post. */
function Row({ post, when }: { post: PostView; when: ReactNode }) {
  const t = useTranslations("studio.publishDesk")
  const title = post.targets.map((target) => (typeof target.options.title === "string" ? target.options.title.trim() : "")).find(Boolean)
  const text = title || post.body.trim() || post.targets.find((target) => target.bodyOverride?.trim())?.bodyOverride?.trim() || ""
  // One mark per network, not per account: a post to two Facebook pages is still one Facebook post.
  const networks = [...new Set(post.targets.map((target) => target.network))]
  return (
    <li className="flex min-w-0">
      <Link
        href={`/studio/publish/${post.id}`}
        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 -outline-offset-2 outline-primary hover:bg-muted/50 focus-visible:outline-2"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className={cn("truncate text-sm", !text && "text-muted-foreground")}>
            {text || (post.media.length > 0 ? t("noText") : t("emptyDraft"))}
          </p>
          <p className="flex min-h-4 items-center gap-2 text-xs text-muted-foreground tabular-nums">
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
            {post.media.length > 1 ? (
              <span className="flex items-center gap-1">
                <ImagesIcon aria-hidden className="size-3.5" />
                {t.rich("files", { count: post.media.length, hidden })}
              </span>
            ) : null}
            <span>{when}</span>
          </p>
        </div>
        {post.media[0] ? <MediaThumb media={post.media[0]} className="size-10 shrink-0" /> : null}
      </Link>
    </li>
  )
}

/** The desk in outline: two panels, a heading and a few rows each. */
export function PublishDeskSkeleton() {
  const t = useTranslations("studio.publishDesk")
  return (
    <div role="status" className="grid grid-cols-[repeat(auto-fit,minmax(min(20rem,100%),1fr))] gap-4">
      <span className="sr-only">{t("loading")}</span>
      {[0, 1].map((panel) => (
        <div key={panel} className="flex flex-col overflow-hidden rounded-lg border">
          <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2.5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-3 w-24" />
          </div>
          <div className="flex flex-col divide-y">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex flex-col gap-2 px-4 py-3">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-40" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
