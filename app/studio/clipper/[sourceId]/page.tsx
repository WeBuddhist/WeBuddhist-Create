import type { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"
import { z } from "zod"

import { SourceDesk } from "@/components/clipper/source-desk"
import { Skeleton } from "@/components/ui/skeleton"
import { requireUser } from "@/lib/auth"
import { getSource } from "@/lib/clipper/sources"
import { db } from "@/lib/db"

export const metadata: Metadata = { title: "Clipper" }

/* One video in the Clipper: where it stands while its talk is written
   down, then its clips beside what was said
   (components/clipper/source-desk.tsx). Only its owner can open it; to
   anyone else there is no such page. The page renders the video as it is
   at the request and the desk keeps it current from there.

   On a wide screen the desk is one screen (`fills-screen:`, components/
   studio/studio-shell.tsx): its heading stays, and its two sides scroll
   inside themselves. */
export default function SourcePage({ params }: PageProps<"/studio/clipper/[sourceId]">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col px-5 py-8 sm:px-8 fills-screen:min-h-144 fills-screen:flex-1 fills-screen:pb-4">
      <Suspense fallback={<DeskSkeleton />}>
        <Source params={params} />
      </Suspense>
    </main>
  )
}

async function Source({ params }: Pick<PageProps<"/studio/clipper/[sourceId]">, "params">) {
  const { sourceId } = await params
  const user = await requireUser(`/studio/clipper/${sourceId}`)
  if (!z.uuid().safeParse(sourceId).success) notFound()

  const source = await getSource(db(), user.id, sourceId)
  if (!source) notFound()
  return <SourceDesk initial={source} />
}

function DeskSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">Loading the video</span>
      <Skeleton className="h-8 w-80 max-w-full" />
      <div className="grid gap-8 lg:grid-cols-2">
        <Skeleton className="aspect-video w-full" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      </div>
    </div>
  )
}
