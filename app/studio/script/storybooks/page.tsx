import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"

import { BookOpenIcon, FilesIcon, ImagesIcon, PenNibIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { HowItWorks, type Step } from "@/components/studio/how-it-works"
import { StorybookList } from "@/components/storybook/storybook-list"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listStorybooks } from "@/lib/storybooks"

export const metadata: Metadata = { title: "Storybooks" }

/* How a storybook comes about, shown until the first one is made. */
const STEPS: Step[] = [
  { icon: PenNibIcon, title: "Write a story", line: "Or open one you have already written." },
  {
    icon: ImagesIcon,
    title: "Give every scene its picture",
    line: "On the script's Storyboard, each scene is drawn with the story's own characters.",
  },
  { icon: BookOpenIcon, title: "Turn it into a storybook", line: "Read it online like a real book, page by page, or save it as a PDF." },
]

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
      <HowItWorks tool="script" id="how-storybooks-work" heading="A picture book from one of your stories" steps={STEPS}>
        <Button render={<Link href="/studio/script/scripts" />} nativeButton={false}>
          <FilesIcon data-icon="inline-start" />
          My scripts
        </Button>
        <Button variant="outline" render={<Link href="/studio/script" />} nativeButton={false}>
          <PenNibIcon data-icon="inline-start" />
          Write a story
        </Button>
      </HowItWorks>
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
