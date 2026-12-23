import type { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { StorybookEditor } from "@/components/storybook/storybook-editor"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { isImageConfigured } from "@/lib/script/model"
import { getStorybook } from "@/lib/storybooks"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storybook.editorPage")
  return { title: t("metaTitle") }
}

/* One of the creator's storybooks, to edit. Which, and who is asking, are
   only known at request time, so everything below the frame streams in. The
   page leaves the studio's column and takes the whole window, since the
   book is worked on at the size it has here; how wide it gets is the
   editor's to say. */
export default function StorybookPage({ params }: PageProps<"/[locale]/studio/script/storybooks/[bookId]">) {
  return (
    <main className="mx-auto flex w-full flex-col px-5 pt-4 pb-8 sm:px-8">
      <Suspense fallback={<EditorSkeleton />}>
        <Storybook params={params} />
      </Suspense>
    </main>
  )
}

async function Storybook({ params }: Pick<PageProps<"/[locale]/studio/script/storybooks/[bookId]">, "params">) {
  const { bookId } = await params
  const user = await requireUser(`/studio/script/storybooks/${bookId}`)
  const storybook = z.uuid().safeParse(bookId).success ? await getStorybook(db(), user.id, bookId) : null
  if (!storybook) notFound()
  return <StorybookEditor key={storybook.id} storybook={storybook} drawing={isImageConfigured()} />
}

function EditorSkeleton() {
  const t = useTranslations("storybook.editorPage")
  return (
    <div role="status" className="mx-auto flex w-full max-w-[max(68rem,calc((100svh-20rem)*16/9+19.5rem))] flex-col gap-4">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-15 w-72 max-w-full" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        {/* The editor opens on the cover: one page of a 16:9 book (the default), half the column wide (components/storybook/storybook-editor.tsx). */}
        <div className="flex min-w-0 flex-col gap-3">
          <Skeleton className="mx-auto aspect-[8/9] w-full sm:w-1/2" />
          <Skeleton className="h-7" />
          <Skeleton className="h-20" />
        </div>
        {/* The tabs, and the cover's settings under them, which run past the foot of the screen: the page's footer is below the fold before the editor arrives as after. */}
        <div className="flex flex-col gap-4">
          <Skeleton className="h-8" />
          <Skeleton className="h-200" />
        </div>
      </div>
    </div>
  )
}
