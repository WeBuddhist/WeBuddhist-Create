import { useLocale, useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { DocsMenu } from "@/components/docs/docs-menu"
import { DocsNav } from "@/components/docs/docs-nav"
import { LogoMark } from "@/components/home/logo"
import { ArrowRightIcon } from "@/components/icons"
import { LanguageMenu } from "@/components/language-menu"
import { Appearance } from "@/components/studio/appearance"
import { Button } from "@/components/ui/button"
import { DOCS_PATH, docsNav } from "@/lib/docs"
import { legal, site } from "@/lib/site"

/* The docs' frame: a header that stays at the top, the menu down the left
   where there is room (and behind a button in the header where there is
   not), the page, and a footer with the legal pages.

   Public and the same for everyone, like the legal pages: nothing here
   reads the session, the proxy does not gate /docs, and every page is
   prerendered. `data-docs` tells the page's scrolling how tall the header
   is (app/globals.css). */

const link = "outline-offset-4 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2"

export default function DocsLayout({ children }: LayoutProps<"/[locale]/docs">) {
  const nodes = docsNav(useLocale())
  const t = useTranslations("common")

  return (
    <div data-docs className="flex min-h-svh flex-1 flex-col">
      <header className="sticky top-0 z-40 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <DocsMenu nodes={nodes} />
          <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <Link
              href="/"
              aria-label={t("site.home", { site: site.name })}
              className="flex shrink-0 items-center gap-2 outline-offset-4 outline-primary focus-visible:outline-2"
            >
              <LogoMark />
              {/* Beside the menu button and the controls a phone has no room for the name: the mark stands for it. */}
              <span className="max-sm:sr-only">{site.name}</span>
            </Link>
            <span aria-hidden className="font-normal text-muted-foreground">
              /
            </span>
            <Link href={DOCS_PATH} className="outline-offset-4 outline-primary focus-visible:outline-2">
              {t("nav.docs")}
            </Link>
          </div>
          <LanguageMenu compact className="ml-auto" />
          <Appearance />
          <Button
            // A plain link, as on the home page: the studio has to load as a page.
            // The same fixed width as there, too.
            render={<a href={site.studioHref} />}
            nativeButton={false}
            className="max-sm:size-8 max-sm:px-0 sm:w-28"
          >
            <span className="max-sm:sr-only">{t("nav.openStudio")}</span>
            <ArrowRightIcon className="sm:hidden" aria-hidden />
          </Button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1 px-5 sm:px-8">
        <aside className="sticky top-16 hidden h-[calc(100svh-4rem)] w-60 shrink-0 border-r lg:block">
          {/* The links scroll inside the rule beside them, so they fade at its ends and the rule does not. */}
          <div className="h-full scroll-fade-y overflow-y-auto overscroll-contain py-8 pr-6">
            <DocsNav nodes={nodes} />
          </div>
        </aside>
        {/* Where "Skip to content" lands, past the header and the menu. */}
        <main id="content" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          {children}
        </main>
      </div>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-8">
          <p>© 2026 {site.name}</p>
          <nav aria-label={t("nav.legal")}>
            <ul className="flex flex-wrap items-center gap-x-6 gap-y-2">
              {legal.pages.map((page) => (
                <li key={page.href}>
                  <Link href={page.href} className={link}>
                    {t(`legal.${page.id}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  )
}
