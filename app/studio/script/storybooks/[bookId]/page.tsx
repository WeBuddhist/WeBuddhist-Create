import type { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { StorybookEditor } from "@/components/storybook/storybook-editor"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { isImageConfigured } from "@/lib/script/model"
import { getStorybook } from "@/lib/storybooks"

export const metadata: Metadata = { title: "Storybook" }

/* One of the creator's storybooks, to edit. Which, and who is asking, are
   only known at request time, so everything below the frame streams in. */
export default function StorybookPage({ params }: PageProps<"/studio/script/storybooks/[bookId]">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <Suspense fallback={<EditorSkeleton />}>
        <Storybook params={params} />
      </Suspense>
    </main>
  )
}

async function Storybook({ params }: Pick<PageProps<"/studio/script/storybooks/[bookId]">, "params">) {
  const { bookId } = await params
  const user = await requireUser(`/studio/script/storybooks/${bookId}`)
  const storybook = z.uuid().safeParse(bookId).success ? await getStorybook(db(), user.id, bookId) : null
  if (!storybook) notFound()
  return <StorybookEditor key={storybook.id} storybook={storybook} drawing={isImageConfigured()} />
}

function EditorSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">Loading the storybook</span>
      <Skeleton className="h-8 w-72 max-w-full" />
      <div className="grid gap-6 lg:grid-cols-[9.5rem_minmax(0,1fr)_18rem]">
        <Skeleton className="h-16 lg:h-96" />
        <Skeleton className="h-72 lg:h-96" />
        <Skeleton className="h-96" />
      </div>
    </div>
  )
}
