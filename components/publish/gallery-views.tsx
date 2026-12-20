"use client"

import { Suspense } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { CalendarBlankIcon, SquaresFourIcon } from "@/components/icons"
import { cn } from "@/lib/utils"

const views = [
  { href: "/studio/publish/gallery", label: "Grid", icon: SquaresFourIcon },
  { href: "/studio/publish/gallery/calendar", label: "Calendar", icon: CalendarBlankIcon },
]

/* The gallery's two ways of showing the same posts: a grid, or a month.
   Each is a page of its own, so either can be linked to and the back
   button works; this is the pair of links between them, drawn as one
   control. It lives in the gallery's frame (app/studio/publish/gallery/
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
  return (
    // As tall as the button beside it, and its edge drawn the same way.
    <nav aria-label="Show the gallery as" className="flex h-8 rounded-md border p-0.5">
      {views.map(({ href, label, icon: Icon }) => (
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
          {label}
        </Link>
      ))}
    </nav>
  )
}
