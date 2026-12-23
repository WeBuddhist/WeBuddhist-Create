import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"

import { BringVideo } from "@/components/clipper/bring-video"
import { SourceList, SourceListSkeleton } from "@/components/clipper/source-list"
import { FilmStripIcon, NotePencilIcon, UploadSimpleIcon } from "@/components/icons"
import { HowItWorks, type Step } from "@/components/studio/how-it-works"
import { Skeleton } from "@/components/ui/skeleton"
import { requireUser } from "@/lib/auth"
import { listSources } from "@/lib/clipper/sources"
import { db } from "@/lib/db"
import { isModelConfigured, isTranscriberConfigured } from "@/lib/script/model"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("clipper.page")
  return { title: t("metaTitle") }
}

/* What the Clipper does, shown until the first video is brought: each step's drawing, and its words in clipper.page.howItWorks. */
const STEPS = [
  { id: "bring", icon: UploadSimpleIcon },
  { id: "read", icon: NotePencilIcon },
  { id: "make", icon: FilmStripIcon },
] as const

/* The Clipper's front page: where a long video is brought, and the videos
   brought before, or, for a creator who has brought none, how it works. A video's own page (app/[locale]/studio/clipper/[sourceId]) is
   where its talk is read and its clips are chosen. Whose videos they are
   comes with the request, so everything under the heading streams in. */
export default function ClipperPage() {
  const t = useTranslations("clipper.page")
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <Suspense fallback={<ClipperSkeleton />}>
        <Clipper />
      </Suspense>
    </main>
  )
}

async function Clipper() {
  const user = await requireUser("/studio/clipper")
  const sources = await listSources(db(), user.id)
  const ready = isTranscriberConfigured() && isModelConfigured()
  const t = await getTranslations("clipper.page")
  // Until the first video is brought, how the Clipper works comes first, under the page's description: after that the videos themselves say it.
  if (sources.length === 0) {
    const steps: Step[] = STEPS.map((step) => ({
      icon: step.icon,
      title: t(`howItWorks.${step.id}.title`),
      line: t(`howItWorks.${step.id}.line`),
    }))
    return (
      <>
        <HowItWorks tool="clipper" id="how-the-clipper-works" heading={t("howItWorks.heading")} steps={steps} />
        <BringVideo ready={ready} />
      </>
    )
  }
  return (
    <>
      <BringVideo ready={ready} />
      <section className="flex flex-col gap-3" aria-labelledby="your-videos">
        <h2 id="your-videos" className="text-sm font-medium">
          {t("yourVideos")}
          <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{sources.length}</span>
        </h2>
        <SourceList sources={sources} />
      </section>
    </>
  )
}

/* The page for a creator who has brought videos, in outline: where a video is dropped, at its own size, then the videos. */
function ClipperSkeleton() {
  return (
    <>
      <div className="@container rounded-lg border border-dashed border-muted-foreground/40 p-5">
        <div className="flex flex-col items-start gap-4 @lg:flex-row @lg:items-center">
          <Skeleton className="size-10 shrink-0 rounded-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex h-5 items-center">
              <Skeleton className="h-4 w-40" />
            </div>
            <div className="flex h-4 items-center">
              <Skeleton className="h-3 w-64 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-8 w-36" />
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex h-5 items-center">
          <Skeleton className="h-4 w-24" />
        </div>
        <SourceListSkeleton />
      </div>
    </>
  )
}
