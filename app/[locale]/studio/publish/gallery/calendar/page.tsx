import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getLocale, getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"

import { CaretLeftIcon, CaretRightIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { CalendarGrid } from "@/components/publish/calendar-grid"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listPostsBetween } from "@/lib/posts"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("publish.calendarPage")
  return { title: t("metaTitle") }
}

const CALENDAR = "/studio/publish/gallery/calendar"
const DAY_MS = 24 * 60 * 60_000
/** "December 2026", in the page's language. The month asked for is a UTC month, so it is named in UTC. */
const monthName = (locale: string) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" })
const monthParam = (year: number, month: number) => {
  const date = new Date(Date.UTC(year, month - 1, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}

/* The gallery as a calendar: a month of what is scheduled and what went
   out, inside the gallery's frame (../layout.tsx). The month comes from
   the address (?month=2026-12), so it can be linked to and the back button
   works; without one it is the current month. */
export default function CalendarPage({ searchParams }: PageProps<"/[locale]/studio/publish/gallery/calendar">) {
  const t = useTranslations("publish.calendarPage")
  return (
    <Suspense
      fallback={
        <div role="status" className="flex flex-col gap-6">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-144 w-full max-md:h-40" />
        </div>
      }
    >
      <Month searchParams={searchParams} />
    </Suspense>
  )
}

async function Month({ searchParams }: Pick<PageProps<"/[locale]/studio/publish/gallery/calendar">, "searchParams">) {
  const { month: asked } = await searchParams
  const user = await requireUser(CALENDAR)
  const t = await getTranslations("publish.calendarPage")
  const locale = await getLocale()

  // Reading "now" is allowed here: the request has already been read above.
  const now = new Date()
  const match = typeof asked === "string" ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(asked) : null
  const year = match ? Number(match[1]) : now.getUTCFullYear()
  const month = match ? Number(match[2]) : now.getUTCMonth() + 1

  // The grid shows up to a week either side of the month, and the reader's
  // zone can be most of a day from UTC: fetch a little wide and let the
  // browser decide which day each post falls on.
  const from = new Date(Date.UTC(year, month - 1, 1) - 8 * DAY_MS)
  const to = new Date(Date.UTC(year, month, 1) + 15 * DAY_MS)
  const posts = await listPostsBetween(db(), user.id, from, to)
  const link = (offset: number) => `${CALENDAR}?month=${monthParam(year, month + offset)}`

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-heading font-semibold tracking-tight">
          {monthName(locale).format(new Date(Date.UTC(year, month - 1, 1)))}
        </h2>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon-sm" aria-label={t("previous")} render={<Link href={link(-1)} />} nativeButton={false}>
            <CaretLeftIcon />
          </Button>
          <Button variant="outline" size="sm" render={<Link href={CALENDAR} />} nativeButton={false}>
            {t("current")}
          </Button>
          <Button variant="outline" size="icon-sm" aria-label={t("next")} render={<Link href={link(1)} />} nativeButton={false}>
            <CaretRightIcon />
          </Button>
        </div>
      </div>
      <CalendarGrid month={monthParam(year, month)} posts={posts} />
      <p className="text-xs text-muted-foreground">{t("note")}</p>
    </>
  )
}
