import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"

import { PenNibIcon, TextAlignLeftIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { ListSkeleton, ScriptList } from "@/components/script/script-list"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listScripts } from "@/lib/scripts"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("script.myScriptsPage")
  return { title: t("metaTitle") }
}

/* A creator's own scripts, the newest first: finished ones, one still
   being written, and those that failed (kept so the request is not lost).
   Whose they are comes with the request, so the list streams in. */
export default function MyScriptsPage() {
  const t = useTranslations("script.myScriptsPage")
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("title")}</h1>
      <Suspense fallback={<ListSkeleton />}>
        <MyScripts />
      </Suspense>
    </main>
  )
}

async function MyScripts() {
  const user = await requireUser("/studio/script/scripts")
  const scripts = await listScripts(db(), user.id)
  if (scripts.length === 0) {
    const t = await getTranslations("script.myScriptsPage")
    return (
      <Empty className="rounded-lg border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TextAlignLeftIcon />
          </EmptyMedia>
          <EmptyTitle>{t("empty.title")}</EmptyTitle>
          <EmptyDescription>{t("empty.body")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button render={<Link href="/studio/script" />} nativeButton={false}>
            <PenNibIcon data-icon="inline-start" />
            {t("empty.write")}
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return <ScriptList scripts={scripts} />
}
