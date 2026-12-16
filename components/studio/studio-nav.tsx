"use client"

import { Suspense } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { CaretDownIcon } from "@phosphor-icons/react"

import { studioTools, type StudioPlace } from "@/components/studio/tools"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItemText,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

/* The studio's way around: the four tools in the header, in the order a
   piece of work moves through them. From `lg` up they stand before the
   account, on the header's far side; below that the header has no room for
   them, so they have a row of their own under the logo and are spread
   across the page (components/studio/studio-shell.tsx places them). The way
   home is the logo.

   The tool you are in has the tint. A tool that is not built yet is dimmed
   and says so when pointed at. A tool with pages of its own (Script: where
   a script is asked for, a creator's scripts, and those others have shared)
   is not a link but a button, which opens a menu of those pages, each with
   a line on what is there.

   Which tool is current comes from the URL, which under Cache Components is
   not known while the shell is prerendered for a page with a dynamic
   segment. That read sits behind its own boundary; the fallback is the same
   links with nothing marked. */

export function StudioNav({ className }: { className?: string }) {
  return (
    <Suspense fallback={<StudioNavItems pathname={null} className={className} />}>
      <CurrentStudioNavItems className={className} />
    </Suspense>
  )
}

function CurrentStudioNavItems({ className }: { className?: string }) {
  return <StudioNavItems pathname={usePathname()} className={className} />
}

/** Which of a tool's own pages an address is on, if any: the last that fits, so a page under a later one is not taken for an earlier one whose address begins it. */
export function currentPlace(places: StudioPlace[], pathname: string | null) {
  return places.findLast((place) => pathname === place.href || (!place.exact && Boolean(pathname?.startsWith(`${place.href}/`))))
}

const cell = "relative flex h-full w-full items-center justify-center gap-1 px-1 text-sm font-medium lg:px-2.5"

const live =
  "cursor-pointer text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-2"

export function StudioNavItems({ pathname, className }: { pathname: string | null; className?: string }) {
  return (
    <nav aria-label="Studio" className={className}>
      <ul className="flex h-10 lg:h-8 lg:gap-1">
        {studioTools.map((tool) => {
          // A tool is itself and everything under it.
          const current = Boolean(tool.href && pathname && (pathname === tool.href || pathname.startsWith(`${tool.href}/`)))
          return (
            <li key={tool.id} className="flex min-w-0 flex-1 lg:flex-none">
              {tool.places ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    data-current={current || undefined}
                    className={cn(
                      cell,
                      live,
                      "group/tool data-current:bg-foreground/10 data-current:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground",
                    )}
                  >
                    {tool.name}
                    <CaretDownIcon
                      aria-hidden
                      className="size-3 shrink-0 transition-transform group-aria-expanded/tool:rotate-180 motion-reduce:transition-none"
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-72 max-w-(--available-width)">
                    {tool.places.map((place) => (
                      <DropdownMenuLinkItem
                        key={place.href}
                        render={<Link href={place.href} />}
                        aria-current={place === currentPlace(tool.places ?? [], pathname) ? "page" : undefined}
                        className="items-start gap-3 px-3 aria-[current=page]:font-medium aria-[current=page]:shadow-[inset_2px_0_0_var(--primary)]"
                      >
                        <DropdownMenuItemText icon={place.icon} name={place.name} note={place.description} />
                      </DropdownMenuLinkItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : tool.href ? (
                <Link
                  href={tool.href}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    cell,
                    live,
                    "active:translate-y-px aria-[current=page]:bg-foreground/10 aria-[current=page]:text-foreground",
                  )}
                >
                  {tool.name}
                </Link>
              ) : (
                <span aria-disabled="true" className={cn(cell, "group/soon cursor-default text-muted-foreground")}>
                  {/* Dimmed on its own, so the note under it stays at full strength. */}
                  <span className="opacity-50">{tool.name}</span>
                  <span className="sr-only">, coming soon</span>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute top-full left-1/2 z-40 mt-2 -translate-x-1/2 border bg-popover px-2 py-1 text-xs font-normal whitespace-nowrap text-popover-foreground opacity-0 shadow-md transition-opacity duration-150 group-hover/soon:opacity-100"
                  >
                    Coming soon
                  </span>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
