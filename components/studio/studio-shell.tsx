import type { ReactNode } from "react"
import { useLocale, useTranslations } from "next-intl"

import { getPathname } from "@/i18n/navigation"
import { StudioDrawer } from "@/components/studio/studio-drawer"
import { StudioSidebar } from "@/components/studio/studio-sidebar"
import { legal, site } from "@/lib/site"

/* The studio's frame: the sidebar down the left, with the name, the way
   around the tools, the docs, the appearance and who is signed in
   (components/studio/studio-sidebar.tsx); beside it the page, and a footer
   with the legal pages.

   From `lg` up the sidebar stands beside the page and stays put while the
   page scrolls. Below that it is a drawer, opened from a slim bar along the
   top (components/studio/studio-drawer.tsx).

   A page marked `data-fill-screen` (app/[locale]/studio/script/page.tsx) is one
   screen with the bar and the footer: the column is then exactly the
   screen's height and the page takes what the bar and the footer leave, so
   nothing scrolls but what the page scrolls inside itself. On a screen too
   short for the page's least height, it all scrolls as any other page.
   `fills-screen:` (app/globals.css) is the test, and passes over a page
   that Next keeps hidden after you have left it.

   The page keeps the column the rest of the site uses, so the body has the
   same measure as on the home page and in the docs. */
type Props = {
  /** Who is signed in, for the sidebar. Rendered on the server, behind its own boundary. */
  account: ReactNode
  children: ReactNode
}

export function StudioShell({ account, children }: Props) {
  const t = useTranslations("common")
  const locale = useLocale()
  return (
    <div className="flex min-h-svh flex-1 bg-background">
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 border-e border-sidebar-border bg-sidebar lg:block">
        <StudioSidebar account={account} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col fills-screen:h-svh">
        <StudioDrawer account={account} />

        {/* Where "Skip to content" lands, past the way around. */}
        <div id="content" tabIndex={-1} className="flex flex-1 flex-col outline-none fills-screen:min-h-0">
          {children}
        </div>

        {/* YouTube's rules ask that the privacy policy be within reach at all
            times, not only on the way in. */}
        <footer className="mx-auto w-full max-w-6xl shrink-0 px-5 sm:px-8">
          <div className="flex flex-col gap-3 border-t py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <p>© 2026 {site.name}</p>
            <nav aria-label={t("nav.legal")}>
              <ul className="flex flex-wrap items-center gap-x-6 gap-y-2">
                {legal.pages.map((page) => (
                  <li key={page.href}>
                    {/* A plain link, so the address names the language itself: the policy opens in the one the studio is being read in. */}
                    <a
                      href={getPathname({ href: page.href, locale })}
                      className="outline-offset-4 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2"
                    >
                      {t(`legal.${page.id}`)}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </footer>
      </div>
    </div>
  )
}
