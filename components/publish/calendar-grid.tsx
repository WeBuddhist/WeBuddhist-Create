"use client"

import { useState, useSyncExternalStore } from "react"
import { useLocale, useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { CheckIcon, ClockIcon, PaperPlaneTiltIcon, PencilSimpleIcon, WarningIcon, type Icon } from "@/components/icons"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useStatusLabels } from "@/components/publish/status"
import type { PostView } from "@/lib/posts"
import { cn } from "@/lib/utils"

type Props = {
  /** The month shown, as "2026-12". */
  month: string
  posts: PostView[]
}

const subscribe = () => () => {}
const pad = (value: number) => String(value).padStart(2, "0")
/** A day as <time> wants it, and as the key posts are grouped by. */
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/* How the calendar writes a time, a day and the days of the week, in the
   page's language like the rest of the page, so the server and the browser
   write the same. No time zone is named: the reader's own is the point.
   Made once for a language and kept, since every day's cell asks. */
type Formats = {
  time: Intl.DateTimeFormat
  /** A day in full, for a screen reader and for the list on a phone. */
  fullDay: Intl.DateTimeFormat
  /** Monday to Sunday, short, as the grid's columns are headed. */
  weekdays: string[]
}
const formatsByLocale = new Map<string, Formats>()
function formatsFor(locale: string): Formats {
  let formats = formatsByLocale.get(locale)
  if (!formats) {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" })
    formats = {
      time: new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }),
      fullDay: new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }),
      // 1 January 2024 was a Monday.
      weekdays: Array.from({ length: 7 }, (_, index) => weekday.format(new Date(2024, 0, 1 + index))),
    }
    formatsByLocale.set(locale, formats)
  }
  return formats
}
const useFormats = () => formatsFor(useLocale())

/** The moment a post belongs to on the calendar: when it goes out, or when it went. */
const momentOf = (post: PostView) => new Date(post.scheduledAt ?? post.publishedAt ?? post.updatedAt)

/* A post's state is drawn twice, as a colour and as a mark, so it does not
   rest on telling the colours apart. The words come from status.tsx. */
const looks: Record<PostView["status"], { mark: Icon; tone: string }> = {
  draft: { mark: PencilSimpleIcon, tone: "border-border" },
  scheduled: { mark: ClockIcon, tone: "border-primary bg-primary/10" },
  publishing: { mark: PaperPlaneTiltIcon, tone: "border-primary bg-primary/10" },
  published: { mark: CheckIcon, tone: "border-border bg-muted" },
  partial: { mark: WarningIcon, tone: "border-destructive bg-destructive/10" },
  failed: { mark: WarningIcon, tone: "border-destructive bg-destructive/10" },
}

/* A month of posts, each on the day it goes out or went, in the reader's
   own time zone. Which day a moment falls on depends on that zone, which
   only the browser knows, so the server renders the empty frame and the
   browser fills it in.

   From `md` up it is a month grid. Seven columns do not fit a phone, so
   below that it is the same posts as a list of the days that have any.

   A day's cell shows its first few posts; past that, "and N more" opens
   the whole day in a sheet at the side. */
export function CalendarGrid({ month, posts }: Props) {
  const t = useTranslations("publish.calendarGrid")
  const { fullDay, weekdays } = useFormats()
  const onClient = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
  // The day in the sheet, and whether the sheet is open. Kept apart so the
  // day is still there while the sheet slides out.
  const [sheetDay, setSheetDay] = useState<Date | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const openDay = (day: Date) => {
    setSheetDay(day)
    setSheetOpen(true)
  }
  const [year, monthNumber] = month.split("-").map(Number)
  const first = new Date(year, monthNumber - 1, 1)
  // Weeks start on Monday; back up to the Monday on or before the 1st.
  const start = new Date(year, monthNumber - 1, 1 - ((first.getDay() + 6) % 7))
  const days = Array.from({ length: 42 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index))
  // Five rows are enough for most months; show the sixth only when it holds part of this one.
  const shown = days[35].getMonth() === first.getMonth() ? days : days.slice(0, 35)

  const byDay = new Map<string, PostView[]>()
  if (onClient) {
    const inOrder = [...posts].sort((a, b) => momentOf(a).getTime() - momentOf(b).getTime())
    for (const post of inOrder) {
      const key = dayKey(momentOf(post))
      byDay.set(key, [...(byDay.get(key) ?? []), post])
    }
  }
  const today = onClient ? dayKey(new Date()) : null
  const inMonth = (day: Date) => day.getMonth() === first.getMonth()

  return (
    <>
      <div className="border-t border-l max-md:hidden">
        {/* For the eye only: each day below says its own weekday to a screen reader. */}
        <div aria-hidden className="grid grid-cols-7">
          {weekdays.map((weekday) => (
            <div key={weekday} className="border-r border-b px-2 py-1.5 text-xs font-medium text-muted-foreground">
              {weekday}
            </div>
          ))}
        </div>
        <ol className="grid grid-cols-7">
          {shown.map((day) => {
            const key = dayKey(day)
            const list = byDay.get(key) ?? []
            return (
              <li key={key} className={cn("flex min-h-28 min-w-0 flex-col gap-1 border-r border-b p-1.5", !inMonth(day) && "bg-muted/40")}>
                <DayNumber day={day} dimmed={!inMonth(day)} isToday={key === today} />
                {list.slice(0, 3).map((post) => (
                  <PostChip key={post.id} post={post} />
                ))}
                {list.length > 3 ? (
                  <button
                    type="button"
                    onClick={() => openDay(day)}
                    className="flex h-6 items-center px-1.5 text-left text-xs text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 ease-out-strong hover:text-foreground focus-visible:outline-2"
                  >
                    {t.rich("more", {
                      count: list.length - 3,
                      day: fullDay.format(day),
                      hidden: (chunks) => <span className="sr-only">{chunks}</span>,
                    })}
                  </button>
                ) : null}
              </li>
            )
          })}
        </ol>
      </div>

      <div className="md:hidden">
        {onClient ? (
          <Agenda days={shown.filter((day) => inMonth(day) && byDay.has(dayKey(day)))} byDay={byDay} today={today} />
        ) : (
          <div role="status" className="flex flex-col gap-3">
            <span className="sr-only">{t("loading")}</span>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}
      </div>

      <DaySheet
        day={sheetDay}
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        posts={sheetDay ? (byDay.get(dayKey(sheetDay)) ?? []) : []}
        today={today}
      />
    </>
  )
}

/** One day in full, at the side of the grid: every post on it, in order. */
function DaySheet({
  day,
  open,
  onClose,
  posts,
  today,
}: {
  day: Date | null
  open: boolean
  onClose: () => void
  posts: PostView[]
  today: string | null
}) {
  const t = useTranslations("publish.calendarGrid")
  const { fullDay } = useFormats()
  const isToday = day !== null && dayKey(day) === today
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <SheetContent>
        <SheetHeader className="pr-12">
          <SheetTitle className="flex items-baseline gap-2">
            {day ? <time dateTime={dayKey(day)}>{fullDay.format(day)}</time> : null}
            {isToday ? <span className="text-xs font-normal text-muted-foreground">{t("today")}</span> : null}
          </SheetTitle>
          <SheetDescription>{t("posts", { count: posts.length })}</SheetDescription>
        </SheetHeader>
        <ul className="flex scroll-fade-y flex-col gap-1.5 overflow-y-auto px-4 pb-4">
          {posts.map((post) => (
            <li key={post.id}>
              <PostChip post={post} spelled />
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  )
}

/** The number in a day's corner. Today's is filled, and says so. */
function DayNumber({ day, dimmed, isToday }: { day: Date; dimmed: boolean; isToday: boolean }) {
  const t = useTranslations("publish.calendarGrid")
  const { fullDay } = useFormats()
  return (
    <time
      dateTime={dayKey(day)}
      aria-current={isToday ? "date" : undefined}
      className={cn(
        "flex size-6 items-center justify-center text-xs tabular-nums",
        dimmed && "text-muted-foreground",
        isToday && "bg-primary font-semibold text-primary-foreground",
      )}
    >
      <span aria-hidden>{day.getDate()}</span>
      <span className="sr-only">{isToday ? t("dayToday", { day: fullDay.format(day) }) : fullDay.format(day)}</span>
    </time>
  )
}

/* One post on its day: a mark for its state, the time, and how it begins.
   The state's name is always there for a screen reader, and written out
   where there is room for it (`spelled`). */
function PostChip({ post, spelled = false }: { post: PostView; spelled?: boolean }) {
  const t = useTranslations("publish.calendarGrid")
  const { time } = useFormats()
  const { mark: Mark, tone } = looks[post.status]
  const status = useStatusLabels().post(post.status)
  return (
    <Link
      href={`/studio/publish/${post.id}`}
      className={cn(
        "flex flex-col gap-0.5 border-l-2 px-1.5 py-1 text-xs leading-tight -outline-offset-2 outline-primary hover:opacity-80 focus-visible:outline-2",
        spelled && "gap-1 px-3 py-2 text-sm",
        tone,
      )}
    >
      <span className="flex items-center gap-1 font-medium tabular-nums">
        <Mark aria-hidden className={cn("shrink-0", spelled ? "size-3.5" : "size-3")} />
        <span>{time.format(momentOf(post))}</span>
        <span className={spelled ? "font-normal" : "sr-only"}>{spelled ? t("statusSpelled", { status }) : t("status", { status })}</span>
      </span>
      <span className="truncate">{post.body.trim() || (post.media.length > 0 ? t("mediaPost") : t("noText"))}</span>
    </Link>
  )
}

/** The month on a phone: only the days with something on them, in order. */
function Agenda({ days, byDay, today }: { days: Date[]; byDay: Map<string, PostView[]>; today: string | null }) {
  const t = useTranslations("publish.calendarGrid")
  const { fullDay } = useFormats()
  if (days.length === 0) {
    return <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("nothing")}</p>
  }
  return (
    <ol className="flex flex-col rounded-lg border">
      {days.map((day) => {
        const key = dayKey(day)
        return (
          <li key={key} className="flex flex-col gap-2 border-b p-4 last:border-b-0">
            <h3 className="flex items-baseline gap-2 text-sm font-medium">
              <time dateTime={key} aria-current={key === today ? "date" : undefined}>
                {fullDay.format(day)}
              </time>
              {key === today ? <span className="text-xs font-normal text-muted-foreground">{t("today")}</span> : null}
            </h3>
            <ul className="flex flex-col gap-1.5">
              {(byDay.get(key) ?? []).map((post) => (
                <li key={post.id}>
                  <PostChip post={post} spelled />
                </li>
              ))}
            </ul>
          </li>
        )
      })}
    </ol>
  )
}
