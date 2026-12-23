import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { LocalTime } from "@/components/local-time"
import { useDurationText } from "@/components/script/duration"
import type { ScriptCard } from "@/lib/scripts"

/* Scripts as cards, as many across as fit, in the manner of the
   publisher's gallery (components/publish/post-grid.tsx). A card is a
   title, how the script begins, its tags, and a bottom edge that says
   where it stands and when.

   The same cards serve a creator's own scripts and the directory. Among
   one's own, a card says whether the script is still being written, failed
   or is shared; in the directory every script is finished and shared, so
   the card names its author instead. */
export function ScriptList({ scripts, directory = false }: { scripts: ScriptCard[]; directory?: boolean }) {
  const t = useTranslations("script.scriptList")
  const durationText = useDurationText()
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-3">
      {scripts.map((script) => (
        <li key={script.id} className="flex min-w-0">
          <Link
            href={`/studio/script/${script.id}`}
            className="flex min-w-0 flex-1 flex-col gap-3 rounded-lg border p-4 -outline-offset-2 outline-primary hover:bg-muted/50 focus-visible:outline-2"
          >
            <div className="flex min-h-20 flex-col gap-1 text-sm break-words">
              <p className="line-clamp-2 font-medium">{script.title}</p>
              {script.excerpt ? <p className="line-clamp-3 text-muted-foreground">{script.excerpt}</p> : null}
            </div>
            {script.tags.length > 0 && (directory || script.shared) ? (
              <span className="flex flex-wrap gap-1.5">
                {script.tags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="font-normal">
                    {tag}
                  </Badge>
                ))}
              </span>
            ) : null}
            {/* As tall as a badge even before the browser has written the time, so the card does not jump. */}
            <div className="mt-auto flex min-h-5 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
              {directory ? (
                <span className="min-w-0 truncate">{t("by", { author: script.authorName })}</span>
              ) : (
                <Standing script={script} />
              )}
              <span className="flex items-center gap-1.5 tabular-nums">
                {durationText(script.durationSeconds)}
                <span aria-hidden>·</span>
                <LocalTime iso={script.at} />
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Standing({ script }: { script: ScriptCard }) {
  const t = useTranslations("script.scriptList")
  if (script.status === "generating") return <Badge variant="outline">{t("status.generating")}</Badge>
  if (script.status === "briefed") return <Badge variant="outline">{t("status.briefed")}</Badge>
  if (script.status === "failed") return <Badge variant="destructive">{t("status.failed")}</Badge>
  if (script.shared) return <Badge>{t("status.shared")}</Badge>
  return <span>{t("status.private")}</span>
}

/** The list's own grid, so the page keeps its shape when the scripts arrive. */
export function ListSkeleton() {
  const t = useTranslations("script.scriptList")
  return (
    <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-3">
      <span className="sr-only">{t("loading")}</span>
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className="h-40" />
      ))}
    </div>
  )
}
