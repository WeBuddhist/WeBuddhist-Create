"use client"

import { Suspense } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

/* A tool's own pages, as a row of tabs under the studio's header: Post,
   Gallery and Accounts in Publish. The tool's layout gives the links.
   (Script's pages are in the menu its name opens in the header instead:
   components/studio/studio-nav.tsx.)

   Which page is current comes from the URL, read behind its own boundary
   for the same reason as the studio's own links
   (components/studio/studio-nav.tsx); the fallback is the tabs unmarked. */

export type ToolNavLink = {
  href: string
  label: string
}

type Props = {
  /** The tool's name, for screen readers. */
  label: string
  links: ToolNavLink[]
}

export function ToolNav(props: Props) {
  return (
    <Suspense fallback={<ToolNavLinks pathname={null} {...props} />}>
      <CurrentToolNavLinks {...props} />
    </Suspense>
  )
}

function CurrentToolNavLinks(props: Props) {
  return <ToolNavLinks pathname={usePathname()} {...props} />
}

export function ToolNavLinks({ label, links, pathname }: Props & { pathname: string | null }) {
  // The last that fits, so a page under a later link is not taken for an earlier one whose address begins it.
  const current = links.findLast((link) => pathname === link.href || pathname?.startsWith(`${link.href}/`))?.href
  return (
    <nav aria-label={label} className="flex h-10 gap-1 border-b">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={link.href === current ? "page" : undefined}
          className={cn(
            "-mb-px flex items-center border-b-2 border-transparent px-3 text-sm text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2",
            "aria-[current=page]:border-primary aria-[current=page]:font-medium aria-[current=page]:text-foreground",
          )}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  )
}
