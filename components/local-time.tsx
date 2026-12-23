"use client"

import { useMemo, useSyncExternalStore } from "react"
import { useLocale } from "next-intl"

const SHAPE = { dateStyle: "medium", timeStyle: "short" } as const
const subscribe = () => () => {}

/* A moment, written in the page's language and the reader's own time zone.
   The server does not know the zone, so it writes the moment in UTC, unseen, to hold the
   space, and the browser writes it over in the reader's own: the words
   beside it keep their place instead of moving when the time arrives.
   The <time> element carries the exact value either way. */
export function LocalTime({ iso, className }: { iso: string; className?: string }) {
  const locale = useLocale()
  const format = useMemo(() => new Intl.DateTimeFormat(locale, SHAPE), [locale])
  // The same shape in a fixed zone, so the server and the browser's first render write the same placeholder.
  const placeholder = useMemo(() => new Intl.DateTimeFormat(locale, { ...SHAPE, timeZone: "UTC" }), [locale])
  const text = useSyncExternalStore(
    subscribe,
    () => format.format(new Date(iso)),
    () => null,
  )
  return (
    <time dateTime={iso} className={className}>
      {text ?? <span className="invisible">{placeholder.format(new Date(iso))}</span>}
    </time>
  )
}
