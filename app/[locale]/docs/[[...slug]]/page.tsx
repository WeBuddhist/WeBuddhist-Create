import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getLocale, getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"
import { notFound } from "next/navigation"
import { findNeighbour } from "fumadocs-core/page-tree"

import { DocsToc } from "@/components/docs/docs-toc"
import { mdxComponents } from "@/components/docs/mdx"
import { ArrowLeftIcon, ArrowRightIcon, CaretRightIcon } from "@/components/icons"
import { Skeleton } from "@/components/ui/skeleton"
import { withLocale, type Locale } from "@/i18n/locales"
import { DOCS_PATH, docsPages, docsTrail, source } from "@/lib/docs"
import { site } from "@/lib/site"

/* One docs page: where it sits, its title and what it is about, the text
   (an MDX file under content/docs, drawn with components/docs/mdx.tsx),
   the pages before and after it, and its headings alongside. Every page
   is known when the studio is built, so all of them are prerendered and an
   address that is not one of them is a 404.

   Which page it is comes from the address, so it is read inside a
   boundary. That keeps the frame around it (app/[locale]/docs/layout.tsx) the same
   for every docs link, and a link shows it at once while the page's own
   text arrives. A page opened directly is whole in its prerendered HTML.

   A guide is written in English and translated in a file beside it
   (lib/docs.ts). Where a page has no translation yet it is read in
   English, inside the translated frame, and says so in one quiet line
   under its title. */

// The pages, once each: the language is the layout's to list (app/[locale]/layout.tsx).
export function generateStaticParams() {
  return docsPages().map((page) => ({ slug: page.slugs }))
}

/** Whether the page found for a language is in that language, or the English one standing in for it. */
const inLanguage = (page: { locale?: string }, locale: Locale) => page.locale === locale

export async function generateMetadata({ params }: PageProps<"/[locale]/docs/[[...slug]]">): Promise<Metadata> {
  const locale = (await getLocale()) as Locale
  const page = source.getPage((await params).slug, locale)
  if (!page) notFound()
  const t = await getTranslations("docs.page")
  return {
    title: page.url === DOCS_PATH ? t("metaTitle", { site: site.name }) : t("metaTitlePage", { title: page.data.title, site: site.name }),
    description: page.data.description,
    // A translated page is its own page; one still read in English is a copy of the English page.
    alternates: { canonical: inLanguage(page, locale) ? withLocale(page.url, locale) : page.url },
  }
}

const quiet = "outline-offset-4 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2"

export default function DocsPage({ params }: PageProps<"/[locale]/docs/[[...slug]]">) {
  return (
    <Suspense fallback={<DocSkeleton />}>
      <Doc params={params} />
    </Suspense>
  )
}

const frame = "flex gap-10 py-10 lg:pl-10 xl:justify-between"
const column = "w-full max-w-2xl min-w-0"

async function Doc({ params }: Pick<PageProps<"/[locale]/docs/[[...slug]]">, "params">) {
  const locale = (await getLocale()) as Locale
  const page = source.getPage((await params).slug, locale)
  if (!page) notFound()

  const tree = source.getPageTree(locale)
  const { body: Body, toc, title, description } = page.data
  // The folders the page is in. A folder is a link where it has a page of its own.
  const trail = docsTrail(page.url, locale)
  const { previous, next } = findNeighbour(tree, page.url)
  const t = await getTranslations()
  const translated = inLanguage(page, locale)

  return (
    <div className={frame}>
      <article className={column}>
        <header>
          {page.url === DOCS_PATH ? null : (
            <nav aria-label={t("docs.page.breadcrumb")} className="mb-4">
              <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
                <li>
                  <Link href={DOCS_PATH} className={quiet}>
                    {t("common.nav.docs")}
                  </Link>
                </li>
                {trail.map((folder) => (
                  <li key={folder.title} className="flex items-center gap-1.5">
                    <CaretRightIcon aria-hidden className="size-3 shrink-0" />
                    {folder.href ? (
                      <Link prefetch href={folder.href} className={quiet}>
                        {folder.title}
                      </Link>
                    ) : (
                      folder.title
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <h1 className="font-heading text-3xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
          {description ? <p className="mt-4 text-lg leading-relaxed text-pretty text-muted-foreground">{description}</p> : null}
          {translated ? null : <p className="mt-4 text-sm text-pretty text-muted-foreground">{t("docs.englishOnly")}</p>}
        </header>

        <div className="mt-8">
          <Body components={mdxComponents} />
        </div>

        {previous || next ? (
          <nav aria-label={t("docs.page.morePages")} className="mt-16 grid gap-3 border-t pt-6 sm:grid-cols-2">
            {previous ? (
              <Link
                prefetch
                href={previous.url}
                className="group flex flex-col gap-1 rounded-lg border p-4 -outline-offset-2 outline-primary transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-2"
              >
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ArrowLeftIcon aria-hidden className="size-3.5" />
                  {t("docs.page.previous")}
                </span>
                <span className="text-sm font-medium">{previous.name}</span>
              </Link>
            ) : null}
            {next ? (
              <Link
                prefetch
                href={next.url}
                className="group flex flex-col gap-1 rounded-lg border p-4 -outline-offset-2 outline-primary transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-2 sm:col-start-2 sm:items-end sm:text-right"
              >
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {t("docs.page.next")}
                  <ArrowRightIcon aria-hidden className="size-3.5" />
                </span>
                <span className="text-sm font-medium">{next.name}</span>
              </Link>
            ) : null}
          </nav>
        ) : null}
      </article>

      <aside className="hidden w-52 shrink-0 xl:block">
        <div className="sticky top-24">
          <DocsToc items={toc} />
        </div>
      </aside>
    </div>
  )
}

/* A page in outline, in the same column: where it sits, its title, what it
   is about, and the first of its text. */
function DocSkeleton() {
  const t = useTranslations("docs.page")

  return (
    <div className={frame}>
      <div role="status" className={column}>
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="mb-4 h-5 w-48" />
        <Skeleton className="h-9 w-72 max-w-full sm:h-10" />
        <Skeleton className="mt-5 h-5 w-full" />
        <Skeleton className="mt-2.5 h-5 w-2/3" />
        <div className="mt-10 flex flex-col gap-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
        <Skeleton className="mt-8 h-56 w-full" />
      </div>
    </div>
  )
}
