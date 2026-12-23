import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"

import { Button } from "@/components/ui/button"
import { Logo } from "@/components/home/logo"
import { LanguageMenu } from "@/components/language-menu"
import { site } from "@/lib/site"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common.notFound")
  return { title: `${t("metaTitle")} · ${site.name}` }
}

/* Any address the site does not have. Next sends this file along with
   every page, so it stays a Server Component with plain links. */
export default async function NotFound() {
  const t = await getTranslations("common")
  return (
    <>
      <header className="mx-auto flex h-16 w-full max-w-6xl shrink-0 items-center justify-between gap-3 px-5 sm:px-8">
        <Link
          href="/"
          aria-label={t("site.home", { site: site.name })}
          className="outline-offset-4 outline-primary focus-visible:outline-2"
        >
          <Logo />
        </Link>
        <LanguageMenu />
      </header>
      <main
        id="content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-5 py-10 outline-none sm:px-8"
      >
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-heading font-semibold tracking-tight text-balance">{t("notFound.title")}</h1>
          <p className="text-base leading-relaxed text-pretty text-muted-foreground">{t("notFound.body")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button render={<Link href="/" />} nativeButton={false}>
            {t("notFound.goHome")}
          </Button>
          <Button variant="outline" render={<Link href={site.studioHref} />} nativeButton={false}>
            {t("notFound.openStudio")}
          </Button>
        </div>
      </main>
    </>
  )
}
