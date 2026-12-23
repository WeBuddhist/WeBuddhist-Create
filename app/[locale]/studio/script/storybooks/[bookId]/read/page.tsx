import type { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { StorybookReader } from "@/components/storybook/storybook-reader"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { getStorybook } from "@/lib/storybooks"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storybook.readPage")
  return { title: t("metaTitle") }
}

/** One of the creator's storybooks, to read, across the whole window as its editor is. */
export default function ReadStorybookPage({ params }: PageProps<"/[locale]/studio/script/storybooks/[bookId]/read">) {
  const t = useTranslations("storybook.readPage")
  return (
    // A cover swings out past the side of the window, which must not grow for it.
    <main className="mx-auto flex w-full flex-1 flex-col overflow-x-clip px-5 py-4 sm:px-8">
      <Suspense
        fallback={
          <div role="status" className="flex flex-col gap-4">
            <span className="sr-only">{t("loading")}</span>
            <Skeleton className="h-8 w-72 max-w-full" />
            <Skeleton className="mx-auto aspect-video w-full max-w-[calc((100svh-14rem)*16/9)]" />
          </div>
        }
      >
        <Storybook params={params} />
      </Suspense>
    </main>
  )
}

async function Storybook({ params }: Pick<PageProps<"/[locale]/studio/script/storybooks/[bookId]/read">, "params">) {
  const { bookId } = await params
  const user = await requireUser(`/studio/script/storybooks/${bookId}/read`)
  const storybook = z.uuid().safeParse(bookId).success ? await getStorybook(db(), user.id, bookId) : null
  if (!storybook) notFound()
  return <StorybookReader key={storybook.id} storybook={storybook} />
}
