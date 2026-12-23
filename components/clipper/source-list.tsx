import Link from "next/link"
import { cn } from "cn"

import { NotePencilIcon, ScissorsIcon, UploadSimpleIcon, WarningIcon } from "@/components/icons"
import { LocalTime } from "@/components/local-time"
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
            <div className="mt-auto flex flex-col gap-1.5 text-xs text-muted-foreground">
              <Standing source={source} />
              {/* A line of its own, so a long status never pushes the date to a second row on one card only. */}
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

/** Where a video stands, as a small drawing and a few words: never by colour alone. */
function Standing({ source }: { source: SourceSummary }) {
  const [StandingIcon, words] =
    source.status === "waiting"
      ? [UploadSimpleIcon, "On its way"]
      : source.status === "listening"
        ? [NotePencilIcon, "Being written down"]
        : source.status === "choosing"
          ? [ScissorsIcon, "Clips being chosen"]
          : source.status === "failed"
            ? [WarningIcon, "Not written down"]
            : [ScissorsIcon, source.clipCount === 0 ? "No clips yet" : source.clipCount === 1 ? "1 clip" : `${source.clipCount} clips`]
  return (
    <span
      className={cn(
        "flex items-center gap-1.5",
        source.status === "failed"
          ? "text-destructive"
          : source.status === "ready" && source.clipCount > 0 && "font-medium text-foreground",
      )}
    >
      <StandingIcon aria-hidden className="size-3.5 shrink-0" />
      {words}
    </span>
  )
}

/** The list's own grid, so the page keeps its shape when the videos arrive. */
export function SourceListSkeleton() {
  return (
    <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-3">
      <span className="sr-only">Loading your videos</span>
      {Array.from({ length: 3 }, (_, index) => (
        <Skeleton key={index} className="h-29" />
      ))}
    </div>
  )
}
