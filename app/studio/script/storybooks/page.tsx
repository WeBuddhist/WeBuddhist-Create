import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"
import { BookOpenIcon, FilesIcon } from "@phosphor-icons/react/dist/ssr"

import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { StorybookList } from "@/components/storybook/storybook-list"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listStorybooks } from "@/lib/storybooks"

export const metadata: Metadata = { title: "Storybooks" }

/* A creator's storybooks, the last changed first. Whose they are comes
   with the request, so the list streams in. */
export default function StorybooksPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <h1 className="text-2xl font-heading font-semibold tracking-tight">Storybooks</h1>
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
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BookOpenIcon />
          </EmptyMedia>
          <EmptyTitle>No storybooks yet</EmptyTitle>
          <EmptyDescription>
            A storybook is made from a story whose scenes all have their picture. Open one of your scripts, go to its Storyboard, and turn
            it into a storybook.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button render={<Link href="/studio/script/scripts" />} nativeButton={false}>
            <FilesIcon data-icon="inline-start" />
            My scripts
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
  return (
    <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(min(11rem,100%),1fr))] gap-6">
      <span className="sr-only">Loading the storybooks</span>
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
