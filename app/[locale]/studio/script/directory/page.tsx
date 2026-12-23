import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"

import { PenNibIcon, UsersThreeIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { ListSkeleton, ScriptList } from "@/components/script/script-list"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listDirectory, listDirectoryTags } from "@/lib/scripts"
import { tidyTags } from "@/lib/script/rules"
import { cn } from "@/lib/utils"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("script.directoryPage")
  return { title: t("metaTitle") }
}

const DIRECTORY = "/studio/script/directory"

/* The scripts creators have shared, the latest first, or those under one
   tag. It is for signed-in creators, like the rest of the studio. The
   heading belongs to the static shell; which tag was asked for, and what
   is shared today, come with the request, so the rest streams in. */
export default function DirectoryPage({ searchParams }: PageProps<"/[locale]/studio/script/directory">) {
  const t = useTranslations("script.directoryPage")
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-pretty text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <Directory searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function Directory({ searchParams }: Pick<PageProps<"/[locale]/studio/script/directory">, "searchParams">) {
  const { tag } = await searchParams
  await requireUser(DIRECTORY)
  const t = await getTranslations("script.directoryPage")
  // A tag in the address is spelled the way tags are kept, so "Patience" finds "patience".
  const [current] = tidyTags(typeof tag === "string" ? [tag] : [])
  const [tags, scripts] = await Promise.all([listDirectoryTags(db()), listDirectory(db(), { tag: current })])

  if (tags.length === 0) {
    return (
      <Empty className="rounded-lg border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UsersThreeIcon />
          </EmptyMedia>
          <EmptyTitle>{t("empty.title")}</EmptyTitle>
          <EmptyDescription>{t("empty.body")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button render={<Link href="/studio/script" />} nativeButton={false}>
            <PenNibIcon data-icon="inline-start" />
            {t("empty.write")}
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  // The tag asked for is shown even when it is not among the most used, so the page says what it is filtered by.
  const shown = current && !tags.some((item) => item.tag === current) ? [...tags, { tag: current, count: scripts.length }] : tags
  return (
    <>
      <nav aria-label={t("tags")} className="flex flex-wrap gap-1.5">
        <TagLink href={DIRECTORY} current={!current}>
          {t("all")}
        </TagLink>
        {shown.map((item) => (
          <TagLink key={item.tag} href={`${DIRECTORY}?tag=${encodeURIComponent(item.tag)}`} current={item.tag === current}>
            {item.tag}
            <span className="ms-1.5 tabular-nums opacity-70">
              {t.rich("tagCount", { count: item.count, hidden: (chunks) => <span className="sr-only">{chunks}</span> })}
            </span>
          </TagLink>
        ))}
      </nav>
      {scripts.length === 0 ? (
        <Empty className="rounded-lg border">
          <EmptyHeader>
            <EmptyTitle>{t("noneTagged.title", { tag: current ?? "" })}</EmptyTitle>
            <EmptyDescription>{t("noneTagged.body")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" render={<Link href={DIRECTORY} />} nativeButton={false}>
              {t("noneTagged.all")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ScriptList directory scripts={scripts} />
      )}
    </>
  )
}

function TagLink({ href, current, children }: { href: string; current: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={current ? "true" : undefined}
      className={cn(
        "rounded-md border px-2.5 py-1 text-xs text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2",
        "aria-[current=true]:border-primary aria-[current=true]:bg-primary/10 aria-[current=true]:font-medium aria-[current=true]:text-primary",
      )}
    >
      {children}
    </Link>
  )
}
