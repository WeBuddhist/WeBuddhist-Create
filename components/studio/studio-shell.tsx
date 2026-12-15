import type { ReactNode } from "react"
import Link from "next/link"
import { BookOpenIcon } from "@phosphor-icons/react/dist/ssr"

import { LogoMark } from "@/components/home/logo"
import { Appearance } from "@/components/studio/appearance"
import { StudioNav } from "@/components/studio/studio-nav"
import { Button } from "@/components/ui/button"
import { legal, site } from "@/lib/site"

/* The studio's frame, from the top: a header with the name on one side and,
   on the other, the way around the four tools
   (components/studio/studio-nav.tsx), who is signed in, the appearance and
   the docs; the page; and a footer with the legal pages. The way out is in
   the menu the account opens (components/studio/account-menu.tsx).

   The header, the page and the footer share one column, the widest the
   studio uses, so the logo and the body have the same left edge on every
   page. It is the column of the home page and of the docs
   (components/home/hero.tsx, app/docs/layout.tsx), and the header's first
   row has their height and their gap before the last button, so the logo
   and the appearance stay where they were on the way in and out of the
   studio.

   From `lg` up the header is that one row. Below it the tools do not fit
   beside the name and the controls, so they take a second row, across the
   page. --studio-header is the header's height either way, for a page that
   fills the rest of the screen (app/studio/script/page.tsx). */
type Props = {
  /** Who is signed in, for the header. Rendered on the server, behind its own boundary. */
  account: ReactNode
  children: ReactNode
}

export function StudioShell({ account, children }: Props) {
  return (
    <div className="flex min-h-svh flex-1 flex-col bg-background [--studio-header:7.25rem] lg:[--studio-header:4rem]">
      {/* A grid, so the tools can be a second row on a small screen and part
          of the first on a large one, and stay in one place in the page's order. */}
      <header className="mx-auto grid w-full max-w-6xl shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 px-5 sm:px-8 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
        <Link
          href={site.studioHref}
          aria-label={`${site.name} home`}
          className="col-start-1 row-start-1 flex h-16 shrink-0 items-center gap-2 text-sm font-semibold outline-offset-4 outline-primary focus-visible:outline-2"
        >
          <LogoMark />
          {/* On a narrow phone the name does not fit beside the controls: the mark stands for it. */}
          <span className="max-[26rem]:sr-only">{site.name}</span>
        </Link>
        {/* After the logo in the page's order at every width, so the keyboard
            reaches the tools before the account, whichever row they are on. */}
        <StudioNav className="col-span-2 row-start-2 pb-3 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:justify-self-end lg:pb-0" />
        <div className="col-start-2 row-start-1 flex min-w-0 items-center justify-end gap-2 sm:gap-4 lg:col-start-3">
          {account}
          <div className="flex shrink-0 items-center gap-3">
            <Appearance />
            {/* Below `md` the label does not fit beside the rest of the
                header: the icon stands for it there, and the label stays
                for screen readers. The padding is forced to nothing, or the
                button's own padding for a leading icon pushes the icon off
                centre. With its label the button is as wide as "Open the
                studio" on the home page and the docs, so the appearance
                beside it is in the same place on all three. */}
            <Button
              variant="outline"
              render={<Link href={site.docsHref} />}
              nativeButton={false}
              className="max-md:size-8 max-md:px-0! md:w-28"
            >
              <BookOpenIcon data-icon="inline-start" />
              <span className="max-md:sr-only">Docs</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Where "Skip to content" lands, past the header. */}
      <div id="content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </div>

      {/* YouTube's rules ask that the privacy policy be within reach at all
          times, not only on the way in. */}
      <footer className="mx-auto w-full max-w-6xl shrink-0 px-5 sm:px-8">
        <div className="flex flex-col gap-3 border-t py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <p>© 2026 {site.name}</p>
          <nav aria-label="Legal">
            <ul className="flex flex-wrap items-center gap-x-6 gap-y-2">
              {legal.pages.map((page) => (
                <li key={page.href}>
                  <a
                    href={page.href}
                    className="outline-offset-4 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2"
                  >
                    {page.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  )
}
