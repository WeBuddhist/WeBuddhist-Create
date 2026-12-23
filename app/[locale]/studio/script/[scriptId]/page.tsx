import type { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { ScriptReader } from "@/components/script/script-reader"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { isImageConfigured, isSpeechConfigured } from "@/lib/script/model"
import { getScript } from "@/lib/scripts"
import { storybooksOf } from "@/lib/storybooks"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("script.scriptPage")
  return { title: t("metaTitle") }
}

/* One script: the creator's own, at whatever stage it is, or one that
   another creator has shared. Which script, and who is asking, are only
   known at request time, so everything below the frame streams in. */
export default function ScriptPage({ params }: PageProps<"/[locale]/studio/script/[scriptId]">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <Suspense fallback={<ScriptSkeleton />}>
        <Script params={params} />
      </Suspense>
    </main>
  )
}

async function Script({ params }: Pick<PageProps<"/[locale]/studio/script/[scriptId]">, "params">) {
  const { scriptId } = await params
  const user = await requireUser(`/studio/script/${scriptId}`)
  if (!z.uuid().safeParse(scriptId).success) notFound()

  const script = await getScript(db(), user.id, scriptId)
  if (!script) notFound()
  const storybooks = script.mine ? await storybooksOf(db(), user.id, script.id) : []
  return <ScriptReader script={script} drawing={isImageConfigured()} speaking={isSpeechConfigured()} storybooks={storybooks} />
}

function ScriptSkeleton() {
  const t = useTranslations("script.scriptPage")
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-8 w-72 max-w-full" />
      <div className="flex flex-col gap-6">
        <Skeleton className="h-9 w-full max-w-2xl" />
        {/* A script runs past the foot of the screen, so its place does too: the footer is below the fold before it arrives as after. */}
        <Skeleton className="h-svh w-full" />
      </div>
    </div>
  )
}
