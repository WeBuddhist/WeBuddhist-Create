import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"

import { CreatorsList } from "@/components/credits/creators-list"
import { RequestCard } from "@/components/credits/request-card"
import { Skeleton } from "@/components/ui/skeleton"
import { requireUser } from "@/lib/auth"
import { adminView, isAdmin } from "@/lib/credits"
import { CREDITS_ADMIN_HREF } from "@/lib/credits/rules"
import { db } from "@/lib/db"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("credits.requests")
  return { title: t("metaTitle") }
}

/* The admins' page: the requests for more credits that are waiting, each
   to be answered by hand, and under them everyone who has signed in, to
   add credits to or lift the limit for without being asked. Who is an
   admin is ADMIN_EMAILS (lib/credits.ts); for anyone else this page does
   not exist. */
export default function CreditRequestsPage() {
  const t = useTranslations("credits.requests")
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <Suspense fallback={<RequestsSkeleton />}>
        <Requests />
      </Suspense>
    </main>
  )
}

async function Requests() {
  const user = await requireUser(CREDITS_ADMIN_HREF)
  if (!isAdmin(user.email)) notFound()
  const view = await adminView(db(), user)
  const t = await getTranslations("credits.requests")
  const noLimit = (await getTranslations("credits.noLimit"))("name")

  return (
    <>
      <section aria-labelledby="waiting-requests" className="flex flex-col gap-3">
        <h2 id="waiting-requests" className="text-sm font-medium">
          {t("waiting")}
          <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{view.waiting.length}</span>
        </h2>
        {view.waiting.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("nobody")}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {view.waiting.map((request) => (
              <RequestCard key={request.id} request={request} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="all-creators" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="all-creators" className="text-sm font-medium">
            {t("creators")}
            <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{view.creators.length}</span>
          </h2>
          <p className="text-xs text-muted-foreground">{t("creatorsHelp", { name: noLimit })}</p>
        </div>
        <CreatorsList creators={view.creators} />
      </section>
    </>
  )
}

function RequestsSkeleton() {
  const t = useTranslations("credits.requests")
  return (
    <div role="status" className="flex flex-col gap-8">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  )
}
