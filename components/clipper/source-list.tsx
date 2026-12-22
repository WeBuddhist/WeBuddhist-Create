import Link from "next/link"

import { LocalTime } from "@/components/local-time"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { clock, type SourceSummary } from "@/lib/clipper/rules"

/* A creator's videos as cards, in the manner of their scripts
   (components/script/script-list.tsx): a title, where the video stands,
   how long it runs and when it was brought. */
export function SourceList({ sources }: { sources: SourceSummary[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-3">
      {sources.map((source) => (
        <li key={source.id} className="flex min-w-0">
          <Link
            href={`/studio/clipper/${source.id}`}
            className="flex min-w-0 flex-1 flex-col gap-3 rounded-lg border p-4 -outline-offset-2 outline-primary hover:bg-muted/50 focus-visible:outline-2"
          >
            <p className="line-clamp-2 min-h-10 text-sm font-medium break-words">{source.title}</p>
            {/* As tall as a badge even before the browser has written the time, so the card does not jump. */}
            <div className="mt-auto flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
              <Standing source={source} />
              <span className="flex items-center gap-1.5 tabular-nums">
                {source.durationMs ? (
                  <>
                    {clock(source.durationMs)}
                    <span aria-hidden>·</span>
                  </>
                ) : null}
                <LocalTime iso={source.createdAt} />
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Standing({ source }: { source: SourceSummary }) {
  if (source.status === "waiting") return <Badge variant="outline">On its way</Badge>
  if (source.status === "listening") return <Badge variant="outline">Being written down</Badge>
  if (source.status === "choosing") return <Badge variant="outline">Clips being chosen</Badge>
  if (source.status === "failed") return <Badge variant="destructive">Not written down</Badge>
  return <span>{source.clipCount === 0 ? "No clips yet" : source.clipCount === 1 ? "1 clip" : `${source.clipCount} clips`}</span>
}

/** The list's own grid, so the page keeps its shape when the videos arrive. */
export function SourceListSkeleton() {
  return (
    <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-3">
      <span className="sr-only">Loading your videos</span>
      {Array.from({ length: 3 }, (_, index) => (
        <Skeleton key={index} className="h-24" />
      ))}
    </div>
  )
}
