import type { ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { ArrowRightIcon, BookOpenIcon, TextAlignLeftIcon, type Icon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { LocalTime } from "@/components/local-time"
import { useDurationText } from "@/components/script/duration"
import { bookFonts } from "@/components/storybook/fonts"
import { hidden } from "@/components/studio/hidden"
import type { StudioBadge } from "@/components/studio/tools"
import { CoverView } from "@/components/storybook/opening"
import type { ScriptCard } from "@/lib/scripts"
import type { StorybookCard } from "@/lib/storybooks"
import { cn } from "@/lib/utils"

/* The story desk, on the studio's home beside the publish desk
   (components/studio/publish-desk.tsx), built the same way: the creator's
   latest scripts, their storybooks as covers, and what others have shared
   lately in the directory. Each panel shows a few and leads to its page. */

/** How many scripts each list shows. The page asks for this many. */
export const STORY_ROWS = 3
/** How many covers the storybooks panel shows. */
export const STORY_COVERS = 3

type Props = {
  /** The creator's own scripts, the newest first. */
  scripts: ScriptCard[]
  /** The creator's storybooks, the last changed first. */
  storybooks: StorybookCard[]
  /** Shared scripts, the latest shared first. Shown only when there are some. */
  directory: ScriptCard[]
}

export function StoryDesk({ scripts, storybooks, directory }: Props) {
  const t = useTranslations("studio.storyDesk")
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(20rem,100%),1fr))] gap-4">
      <Panel
        id="desk-scripts"
        title={t("scripts.title")}
        more={{ href: "/studio/script/scripts", label: t("scripts.more") }}
        empty={
          scripts.length === 0
            ? {
                icon: TextAlignLeftIcon,
                title: t("scripts.emptyTitle"),
                text: t("scripts.emptyText"),
                href: "/studio/script",
                label: t("scripts.emptyAction"),
              }
            : null
        }
      >
        <ul className="flex flex-1 flex-col divide-y">
          {scripts.map((script) => (
            <ScriptRow key={script.id} script={script} meta={<Standing script={script} />} />
          ))}
        </ul>
      </Panel>

      <Panel
        id="desk-storybooks"
        title={t("storybooks.title")}
        badge="new"
        more={{ href: "/studio/script/storybooks", label: t("storybooks.more") }}
        empty={
          storybooks.length === 0
            ? {
                icon: BookOpenIcon,
                title: t("storybooks.emptyTitle"),
                text: t("storybooks.emptyText"),
                href: "/studio/script/scripts",
                label: t("storybooks.emptyAction"),
              }
            : null
        }
      >
        <ul className={cn("grid grid-cols-3 gap-3 p-4", bookFonts)}>
          {storybooks.map((storybook) => (
            <li key={storybook.id} className="min-w-0">
              <Link
                href={`/studio/script/storybooks/${storybook.id}`}
                className="group flex flex-col gap-1.5 text-xs outline-offset-4 outline-primary focus-visible:outline-2"
              >
                <div aria-hidden className="outline-1 outline-border group-hover:outline-foreground/40">
                  <CoverView whole={storybook.book} cover={storybook.book.cover} picture={storybook.cover} />
                </div>
                <span className="line-clamp-2 font-medium break-words">{storybook.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      {directory.length > 0 ? (
        <Panel id="desk-directory" title={t("directory.title")} more={{ href: "/studio/script/directory", label: t("directory.more") }}>
          <ul className="flex flex-1 flex-col divide-y">
            {directory.map((script) => (
              <ScriptRow
                key={script.id}
                script={script}
                meta={<span className="min-w-0 truncate">{t("directory.by", { name: script.authorName })}</span>}
              />
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  )
}

type PanelProps = {
  id: string
  title: string
  /** A word beside the title, as the sidebar marks the same place. */
  badge?: StudioBadge
  more: { href: string; label: string }
  /** What to say, and what to do, when there is none; null when there are some. */
  empty?: { icon: Icon; title: string; text: string; href: string; label: string } | null
  children: ReactNode
}

function Panel({ id, title, badge, more, empty, children }: PanelProps) {
  const t = useTranslations("studio.badges")
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col overflow-hidden rounded-lg border">
      <div className="flex items-center justify-between gap-3 border-b bg-muted/40 px-4 py-2.5">
        <h3 id={id} className="flex items-center gap-2 text-sm font-medium">
          {title}
          {badge ? (
            <span className="bg-primary/10 px-1.5 py-px text-[0.6875rem] leading-4 font-medium text-primary">
              {t.rich(badge, { hidden })}
            </span>
          ) : null}
        </h3>
        <Link
          href={more.href}
          className="flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 outline-offset-4 outline-primary hover:text-foreground hover:underline focus-visible:outline-2"
        >
          {more.label}
          <ArrowRightIcon aria-hidden className="size-3.5" />
        </Link>
      </div>
      {empty ? (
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
      ) : (
        children
      )}
    </section>
  )
}

/* One script: its title on a line, and under it where it stands or who
   wrote it, how long it runs and when. The whole row opens the script. */
function ScriptRow({ script, meta }: { script: ScriptCard; meta: ReactNode }) {
  const length = useDurationText()
  return (
    <li className="flex min-w-0">
      <Link
        href={`/studio/script/${script.id}`}
        className="flex min-w-0 flex-1 flex-col gap-1 px-4 py-3 -outline-offset-2 outline-primary hover:bg-muted/50 focus-visible:outline-2"
      >
        <p className="truncate text-sm">{script.title}</p>
        <p className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
          {meta}
          <span className="flex items-center gap-1.5">
            {length(script.durationSeconds)}
            <span aria-hidden>·</span>
            <LocalTime iso={script.at} />
          </span>
        </p>
      </Link>
    </li>
  )
}

/* Where one of the creator's own scripts stands, in the words My scripts uses. */
function Standing({ script }: { script: ScriptCard }) {
  const t = useTranslations("studio.storyDesk.standing")
  if (script.status === "generating") return <Badge variant="outline">{t("generating")}</Badge>
  if (script.status === "briefed") return <Badge variant="outline">{t("briefed")}</Badge>
  if (script.status === "failed") return <Badge variant="destructive">{t("failed")}</Badge>
  if (script.shared) return <Badge>{t("shared")}</Badge>
  return null
}

/** The story desk in outline: two panels, a heading and a few rows each. */
export function StoryDeskSkeleton() {
  const t = useTranslations("studio.storyDesk")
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
