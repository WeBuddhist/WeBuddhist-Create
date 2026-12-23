import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"

import { BookOpenIcon, FilesIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { StorybookList } from "@/components/storybook/storybook-list"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listStorybooks } from "@/lib/storybooks"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storybook.listPage")
  return { title: t("metaTitle") }
}

/* A creator's storybooks, the last changed first. Whose they are comes
   with the request, so the list streams in. */
export default function StorybooksPage() {
  const t = useTranslations("storybook.listPage")
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("title")}</h1>
      <Suspense fallback={<ListSkeleton />}>
        <MyStorybooks />
      </Suspense>
    </main>
  )
}

async function MyStorybooks() {
  const user = await requireUser("/studio/script/storybooks")
  const storybooks = await listStorybooks(db(), user.id)
  if (storybooks.length === 0) {
    const t = await getTranslations("storybook.listPage.empty")
    return (
      <Empty className="rounded-lg border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BookOpenIcon />
          </EmptyMedia>
          <EmptyTitle>{t("title")}</EmptyTitle>
          <EmptyDescription>{t("description")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button render={<Link href="/studio/script/scripts" />} nativeButton={false}>
            <FilesIcon data-icon="inline-start" />
            {t("myScripts")}
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return <StorybookList storybooks={storybooks} />
}

/* Laid out as StorybookList (components/storybook/storybook-list.tsx) lays out its
   cards: the same columns, a cover one page of a 16:9 book (the default) in
   shape, its title and its line of pages and time. */
function ListSkeleton() {
  const t = useTranslations("storybook.listPage")
  return (
    <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(min(11rem,100%),1fr))] gap-6">
      <span className="sr-only">{t("loading")}</span>
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex min-w-0 flex-col gap-2">
          <Skeleton className="aspect-[8/9] w-full" />
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
    </div>
  )
}
