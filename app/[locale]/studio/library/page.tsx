import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"

import { Skeleton } from "@/components/ui/skeleton"
import { LibrarySearch } from "@/components/library/library-search"
import { requireUser } from "@/lib/auth"
import { isLibraryConfigured } from "@/lib/library/search"
import { isModelConfigured } from "@/lib/script/model"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("library.page")
  return { title: t("metaTitle") }
}

/* The Library tool: ask in your own words and get passages of the
   WeBuddhist library to quote, each with its source
   (components/library/library-search.tsx). A passage can be taken to the
   Write page to build a story on. Who is asking and whether this
   deployment can search come with the request, so the page streams in
   behind the frame, as the Write page does.

   Unlike Write it is not held to one screen: the passages are a list
   that grows down the page, and the page scrolls as any other.

   A search is the page's state in the browser, and nothing else
   remembers it. Coming back to this address (the sidebar's "Find
   passages") is not a new page to Next: the dynamic part is fetched again
   and the same component kept, search and all. So, as on Write, the
   search is keyed to the request that rendered it, and every visit
   begins empty. */
export default function LibraryPage() {
  return (
    <main className="mx-auto flex min-h-112 w-full max-w-6xl flex-1 flex-col px-5 py-8 sm:px-8">
      <Suspense fallback={<SearchSkeleton />}>
        <Library />
      </Suspense>
    </main>
  )
}

async function Library() {
  await requireUser("/studio/library")
  return <LibrarySearch key={crypto.randomUUID()} modelReady={isModelConfigured()} libraryReady={isLibraryConfigured()} />
}

/* Drawn in the shape of the page it stands for (components/library/
   library-search.tsx): the heading and its two lines at the top left, the
   question box, its help line, and the row of suggestions. */
function SearchSkeleton() {
  const t = useTranslations("library.page")
  return (
    <div role="status" className="flex flex-1 flex-col gap-4">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-72 max-w-full" />
        <div className="flex max-w-prose flex-col gap-1.5 py-0.5">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-27 w-full" />
        <Skeleton className="h-3 w-80 max-w-full" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-7 w-52" />
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-7 w-20" />
      </div>
    </div>
  )
}
