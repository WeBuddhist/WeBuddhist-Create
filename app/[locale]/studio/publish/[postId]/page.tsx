import type { Metadata } from "next"
import { Suspense } from "react"
import { notFound } from "next/navigation"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { Composer } from "@/components/publish/composer"
import { PostProgress } from "@/components/publish/post-progress"
import { availableNetworks } from "@/lib/publish/adapters"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { getPost } from "@/lib/posts"
import { isWorkerOn } from "@/lib/publish/ticker"
import { listAccounts } from "@/lib/social-accounts"
import { isStorageConfigured } from "@/lib/storage"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("publish.postPage")
  return { title: t("metaTitle") }
}

/* One post. While it is a draft this is the composer; once it has been
   sent it is the record of how that went. Which post, and whose, are only
   known at request time, so everything below the frame streams in. */
export default function PostPage({ params }: PageProps<"/[locale]/studio/publish/[postId]">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <Suspense fallback={<PostSkeleton />}>
        <Post params={params} />
      </Suspense>
    </main>
  )
}

async function Post({ params }: Pick<PageProps<"/[locale]/studio/publish/[postId]">, "params">) {
  const { postId } = await params
  const user = await requireUser(`/studio/publish/${postId}`)
  if (!z.uuid().safeParse(postId).success) notFound()

  const post = await getPost(db(), user.id, postId)
  if (!post) notFound()
  const t = await getTranslations("publish.postPage")

  if (post.status !== "draft") {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("title")}</h1>
        <PostProgress post={post} workerOn={isWorkerOn()} />
      </div>
    )
  }

  const accounts = await listAccounts(db(), user.id)
  return (
    <>
      <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("draftTitle")}</h1>
      <Composer post={post} accounts={accounts} connectable={availableNetworks()} storageReady={isStorageConfigured()} />
    </>
  )
}

function PostSkeleton() {
  const t = useTranslations("publish.postPage")
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}
