import type { Metadata } from "next"
import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { LibrarySearch } from "@/components/library/library-search"
import { requireUser } from "@/lib/auth"
import { isLibraryConfigured } from "@/lib/library/search"
import { isModelConfigured } from "@/lib/script/model"

export const metadata: Metadata = { title: "Library" }

/* The Library tool: ask in your own words and get passages of the
   WeBuddhist library to quote, each with its source
   (components/library/library-search.tsx). A passage can be taken to the
   Write page to build a story on. Who is asking and whether this
   deployment can search come with the request, so the page streams in
   behind the frame, as the Write page does.

   Unlike Write it is not held to one screen: the passages are a list
   that grows down the page, and the page scrolls as any other. */
export default function LibraryPage() {
  return (
    <main className="mx-auto flex min-h-112 w-full max-w-6xl flex-1 flex-col px-5 pt-4 pb-8 sm:px-8">
      <Suspense fallback={<SearchSkeleton />}>
        <Library />
      </Suspense>
    </main>
  )
}

async function Library() {
  await requireUser("/studio/library")
  return <LibrarySearch modelReady={isModelConfigured()} libraryReady={isLibraryConfigured()} />
}

function SearchSkeleton() {
  return (
    <div role="status" className="flex flex-1 flex-col justify-center gap-4">
      <span className="sr-only">Loading the page</span>
      <Skeleton className="mx-auto h-8 w-72 max-w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}
