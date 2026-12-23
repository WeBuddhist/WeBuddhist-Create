import type { ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { CaretLeftIcon, CaretRightIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"

/* The way between the gallery's pages, at the foot of the grid: which posts
   these are of how many, and the page before and after. Each is a link with
   the page in the address, so a page can be shared and the back button
   works. At either end the way further is shown, dimmed, and is not a link.
   With one page there is nowhere to go, and only the count is shown. */
type Props = {
  page: number
  pageCount: number
  total: number
  /** How many posts are on this page, and on a full one. */
  shown: number
  size: number
  href: (page: number) => string
}

export function GalleryPager({ page, pageCount, total, shown, size, href }: Props) {
  const t = useTranslations("publish.galleryPager")
  const first = (page - 1) * size + 1
  return (
    <nav
      aria-label={t("label")}
      className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm text-muted-foreground"
    >
      <p className="tabular-nums">{t("range", { first, last: first + shown - 1, total })}</p>
      {pageCount > 1 ? (
        <div className="flex items-center gap-3">
          <Step to={page > 1 ? href(page - 1) : null} label={t("previousPage")}>
            <CaretLeftIcon data-icon="inline-start" />
            {t("previous")}
          </Step>
          <span className="tabular-nums" aria-current="page">
            {t("page", { page, pageCount })}
          </span>
          <Step to={page < pageCount ? href(page + 1) : null} label={t("nextPage")}>
            {t("next")}
            <CaretRightIcon data-icon="inline-end" />
          </Step>
        </div>
      ) : null}
    </nav>
  )
}

/** `label` is what the step is called aloud: "Previous page". */
function Step({ to, label, children }: { to: string | null; label: string; children: ReactNode }) {
  return to ? (
    <Button variant="outline" size="sm" render={<Link href={to} aria-label={label} />} nativeButton={false}>
      {children}
    </Button>
  ) : (
    <Button variant="outline" size="sm" disabled aria-label={label}>
      {children}
    </Button>
  )
}
