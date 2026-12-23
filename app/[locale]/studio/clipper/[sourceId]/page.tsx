import type { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { DeskLoading, SourceDesk } from "@/components/clipper/source-desk"
import { requireUser } from "@/lib/auth"
import { getSource } from "@/lib/clipper/sources"
import { db } from "@/lib/db"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("clipper.sourcePage")
  return { title: t("metaTitle") }
}

/* One video in the Clipper: where it stands while its talk is written
   down, then its clips beside what was said
   (components/clipper/source-desk.tsx). Only its owner can open it; to
   anyone else there is no such page. The page renders the video as it is
   at the request and the desk keeps it current from there. Until then the
   desk's own outline stands in its place, or, for a video this tab has
   just brought, the very sheet the desk will show.

   On a wide screen the desk is one screen (`fills-screen:`, components/
   studio/studio-shell.tsx): its heading stays, and its two sides scroll
   inside themselves. */
export default function SourcePage({ params }: PageProps<"/[locale]/studio/clipper/[sourceId]">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col px-5 py-8 sm:px-8 fills-screen:min-h-144 fills-screen:flex-1 fills-screen:pb-4">
      <Suspense fallback={<DeskLoading />}>
        <Source params={params} />
      </Suspense>
    </main>
  )
}

async function Source({ params }: Pick<PageProps<"/[locale]/studio/clipper/[sourceId]">, "params">) {
  const { sourceId } = await params
  const user = await requireUser(`/studio/clipper/${sourceId}`)
  if (!z.uuid().safeParse(sourceId).success) notFound()

  const source = await getSource(db(), user.id, sourceId)
  if (!source) notFound()
  return <SourceDesk initial={source} />
}
