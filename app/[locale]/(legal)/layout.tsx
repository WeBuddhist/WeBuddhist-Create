import type { ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { Button } from "@/components/ui/button"
import { Logo } from "@/components/home/logo"
import { LanguageMenu } from "@/components/language-menu"
import { legal, site } from "@/lib/site"

/* The privacy policy, the terms and the deletion instructions. Public and
   the same for everyone, so they are prerendered: nothing here reads the
   session, and the proxy does not gate them. Google's and Meta's reviewers
   open these addresses signed out. */

const link = "outline-offset-4 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2"

export default function LegalLayout({ children }: { children: ReactNode }) {
  const t = useTranslations("common")

  return (
    <>
      {/* The line runs the width of the screen; the logo and the button
          keep to the column the home page's header uses, so neither moves
          on the way here (components/home/hero.tsx). */}
      <header className="shrink-0 border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link
            href="/"
            aria-label={t("site.home", { site: site.name })}
            className="outline-offset-4 outline-primary focus-visible:outline-2"
          >
            <Logo />
          </Link>
          <LanguageMenu compact className="ml-auto" />
          <Button
            // A plain link, as on the home page: the studio has to load as a page.
            render={<a href={site.studioHref} />}
            nativeButton={false}
            variant="outline"
            className="sm:w-28"
          >
            {t("nav.openStudio")}
          </Button>
        </div>
      </header>
      <main id="content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <footer className="border-t">
        <nav aria-label={t("nav.legal")} className="mx-auto max-w-3xl px-5 py-6 sm:px-8">
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <li>
              <Link href="/" className={link}>
                {t("nav.home")}
              </Link>
            </li>
            {legal.pages.map((page) => (
              <li key={page.href}>
                <Link href={page.href} className={link}>
                  {t(`legal.${page.id}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </footer>
    </>
  )
}
