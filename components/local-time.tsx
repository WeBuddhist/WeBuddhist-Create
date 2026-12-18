"use client"

import { useSyncExternalStore } from "react"

const format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })
// The same shape in a fixed locale and zone, so the server and the browser's
// first render write the same placeholder.
const placeholder = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })
const subscribe = () => () => {}

/* A moment, written in the reader's own time zone and locale. The server
   knows neither, so it writes the moment in UTC, unseen, to hold the
   space, and the browser writes it over in the reader's own: the words
   beside it keep their place instead of moving when the time arrives.
   The <time> element carries the exact value either way. */
export function LocalTime({ iso, className }: { iso: string; className?: string }) {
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
