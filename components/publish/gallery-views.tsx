"use client"

import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import { usePathname } from "@/i18n/navigation"

import { CalendarBlankIcon, SquaresFourIcon } from "@/components/icons"
import { cn } from "@/lib/utils"

const views = [
  { href: "/studio/publish/gallery", id: "grid", icon: SquaresFourIcon },
  { href: "/studio/publish/gallery/calendar", id: "calendar", icon: CalendarBlankIcon },
] as const

/* The gallery's two ways of showing the same posts: a grid, or a month.
   Each is a page of its own, so either can be linked to and the back
   button works; this is the pair of links between them, drawn as one
   control. It lives in the gallery's frame (app/[locale]/studio/publish/gallery/
   layout.tsx), so it stays where it is when the view under it changes.

   Which is current comes from the URL, read behind its own boundary like
   the studio's sidebar (components/studio/studio-sidebar.tsx). */
export function GalleryViews() {
  return (
    <Suspense fallback={<ViewLinks pathname={null} />}>
      <CurrentViewLinks />
    </Suspense>
  )
}

function CurrentViewLinks() {
  return <ViewLinks pathname={usePathname()} />
}

function ViewLinks({ pathname }: { pathname: string | null }) {
  const t = useTranslations("publish.galleryViews")
  return (
    // As tall as the button beside it, and its edge drawn the same way.
    <nav aria-label={t("label")} className="flex h-8 rounded-md border p-0.5">
      {views.map(({ href, id, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === pathname ? "page" : undefined}
          className={cn(
            "flex items-center gap-1.5 rounded-sm px-2.5 text-xs text-muted-foreground outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2",
            "aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground",
          )}
        >
          <Icon aria-hidden className="size-4" />
          {t(id)}
        </Link>
      ))}
    </nav>
  )
}
