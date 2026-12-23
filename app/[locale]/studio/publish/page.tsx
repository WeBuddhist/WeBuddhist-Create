import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"

import { Skeleton } from "@/components/ui/skeleton"
import { Composer } from "@/components/publish/composer"
import { availableNetworks } from "@/lib/publish/adapters"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listAccounts } from "@/lib/social-accounts"
import { isStorageConfigured } from "@/lib/storage"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("publish.newPostPage")
  return { title: t("metaTitle") }
}

/* The publisher's front page: a blank composer. Opening it writes nothing;
   the draft is made when there is something in it to keep
   (components/publish/composer.tsx), and from then on it is in the gallery.
   The heading belongs to the static shell; whose accounts the post can go
   to comes with the request, so the composer streams in. */
export default function NewPostPage() {
  const t = useTranslations("publish.newPostPage")
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("title")}</h1>
      <Suspense fallback={<ComposerSkeleton />}>
        <NewPost />
      </Suspense>
    </main>
  )
}

async function NewPost() {
  const user = await requireUser("/studio/publish")
  const accounts = await listAccounts(db(), user.id)
  return <Composer post={null} accounts={accounts} connectable={availableNetworks()} storageReady={isStorageConfigured()} />
}

/* The composer's two columns (Composer's own grid), so the page keeps its
   shape when the composer arrives. */
function ComposerSkeleton() {
  const t = useTranslations("publish.newPostPage")
  return (
    <div role="status" className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col gap-6">
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
      <Skeleton className="h-24 w-full" />
    </div>
  )
}
