import type { Metadata } from "next"
import { Suspense } from "react"
import { getLocale, getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"

import { Logo } from "@/components/home/logo"
import { LanguageMenu } from "@/components/language-menu"
import { SignInCard } from "@/components/login/sign-in-card"
import { SignInPicture } from "@/components/login/sign-in-picture"
import { getPathname } from "@/i18n/navigation"
import type { Locale } from "@/i18n/locales"
import { DEFAULT_RETURN_TO, safeReturnTo } from "@/lib/sign-in"
import { site } from "@/lib/site"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login")
  return {
    title: `${t("metaTitle")} · ${site.name}`,
    description: t("metaDescription", { site: site.name }),
    robots: { index: false },
  }
}

/* The sign-in page. The sign-in block on the left, and from lg a picture on the right; on a phone the
   block stands alone.

   The block needs ?returnTo, which is request data, so it
   streams in behind a boundary whose fallback is the same block pointed at
   the default destination: nothing moves when the real one arrives. The
   proxy has already sent on anyone who is signed in.

   The default destination is the studio in this page's language: the
   sign-in block leaves with a plain page load, which knows nothing of
   languages unless the address says. */
export default async function LoginPage({ searchParams }: PageProps<"/[locale]/login">) {
  const locale = (await getLocale()) as Locale
  const t = await getTranslations("login")
  const tCommon = await getTranslations("common")
  const studio = getPathname({ href: DEFAULT_RETURN_TO, locale })

  return (
    <main id="content" tabIndex={-1} className="grid flex-1 outline-none lg:grid-cols-2">
      <div className="flex flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 px-5 sm:px-8">
          <Link
            href="/"
            aria-label={tCommon("site.home", { site: site.name })}
            className="outline-offset-4 outline-primary focus-visible:outline-2"
          >
            <Logo />
          </Link>
          <LanguageMenu />
        </header>

        <section aria-labelledby="login-title" className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
          <div className="w-full max-w-sm">
            <Suspense fallback={<SignInCard returnTo={studio} />}>
              <SignInFromParams searchParams={searchParams} fallback={studio} />
            </Suspense>
          </div>
        </section>

        <footer className="shrink-0 px-5 pb-6 text-[0.8125rem] leading-normal text-muted-foreground sm:px-8">
          {t.rich("partOf", {
            site: site.name,
            link: (chunks) => (
              <a
                href="https://webuddhist.com"
                className="font-medium text-foreground underline decoration-border underline-offset-4 outline-offset-4 outline-primary transition-colors duration-150 hover:decoration-foreground focus-visible:outline-2"
              >
                {chunks}
              </a>
            ),
          })}
        </footer>
      </div>

      <SignInPicture />
    </main>
  )
}

async function SignInFromParams({
  searchParams,
  fallback,
}: {
  searchParams: PageProps<"/[locale]/login">["searchParams"]
  /** Where to go when the address names nowhere. */
  fallback: string
}) {
  const { returnTo } = await searchParams
  return <SignInCard returnTo={returnTo ? safeReturnTo(returnTo) : fallback} />
}
