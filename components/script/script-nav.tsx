"use client"

import { Suspense } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

const links = [
  { href: "/studio/script", label: "Write" },
  { href: "/studio/script/scripts", label: "My scripts" },
  { href: "/studio/script/directory", label: "Directory" },
]

/* The Script tool's places: where a script is asked for, the scripts a
   creator has, and those other creators have shared. Which is current comes from the URL, read behind its own
   boundary for the same reason as the studio's dock
   (components/studio/dock.tsx); the fallback is the links unmarked. */
export function ScriptNav() {
  return (
    <Suspense fallback={<NavLinks pathname={null} />}>
      <CurrentNavLinks />
    </Suspense>
  )
}

function CurrentNavLinks() {
  return <NavLinks pathname={usePathname()} />
}

function NavLinks({ pathname }: { pathname: string | null }) {
  // A script's own page is under "Write" in the address and belongs to neither place, so the first link fits only exactly.
  const current = links.find((link, index) => pathname === link.href || (index > 0 && pathname?.startsWith(`${link.href}/`)))?.href
  return (
    <nav aria-label="Script" className="flex gap-1 border-b">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={link.href === current ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2",
            "aria-[current=page]:border-primary aria-[current=page]:font-medium aria-[current=page]:text-foreground",
          )}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  )
}
