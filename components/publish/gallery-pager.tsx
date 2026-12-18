import type { ReactNode } from "react"
import Link from "next/link"
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react/dist/ssr"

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
  const first = (page - 1) * size + 1
  return (
    <nav
      aria-label="Pages"
      className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm text-muted-foreground"
    >
      <p className="tabular-nums">
        {first}–{first + shown - 1} of {total} {total === 1 ? "post" : "posts"}
      </p>
      {pageCount > 1 ? (
        <div className="flex items-center gap-3">
          <Step to={page > 1 ? href(page - 1) : null} label="Previous">
            <CaretLeftIcon data-icon="inline-start" />
            Previous
          </Step>
          <span className="tabular-nums" aria-current="page">
            Page {page} of {pageCount}
          </span>
          <Step to={page < pageCount ? href(page + 1) : null} label="Next">
            Next
            <CaretRightIcon data-icon="inline-end" />
          </Step>
        </div>
      ) : null}
    </nav>
  )
}

function Step({ to, label, children }: { to: string | null; label: string; children: ReactNode }) {
  return to ? (
    <Button variant="outline" size="sm" render={<Link href={to} aria-label={`${label} page`} />} nativeButton={false}>
      {children}
    </Button>
  ) : (
    <Button variant="outline" size="sm" disabled aria-label={`${label} page`}>
      {children}
    </Button>
  )
}
