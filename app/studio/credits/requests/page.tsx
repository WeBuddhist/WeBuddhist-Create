import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { CreatorsList } from "@/components/credits/creators-list"
import { RequestCard } from "@/components/credits/request-card"
import { Skeleton } from "@/components/ui/skeleton"
import { requireUser } from "@/lib/auth"
import { adminView, isAdmin } from "@/lib/credits"
import { CREDITS_ADMIN_HREF, NO_LIMIT_NAME } from "@/lib/credits/rules"
import { db } from "@/lib/db"

export const metadata: Metadata = { title: "Credit requests" }

/* The admins' page: the requests for more credits that are waiting, each
   to be answered by hand, and under them everyone who has signed in, to
   add credits to or lift the limit for without being asked. Who is an
   admin is ADMIN_EMAILS (lib/credits.ts); for anyone else this page does
   not exist. */
export default function CreditRequestsPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Credit requests</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Creators who are running low ask here for more. Check that they are one of our partners, then add credits, lift their limit, or
          decline. They read your answer on their Credits page.
        </p>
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

  return (
    <>
      <section aria-labelledby="waiting-requests" className="flex flex-col gap-3">
        <h2 id="waiting-requests" className="text-sm font-medium">
          Waiting<span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{view.waiting.length}</span>
        </h2>
        {view.waiting.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Nobody is waiting for an answer.</p>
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
            Creators<span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{view.creators.length}</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Add credits to anyone, or type a number below zero to take some back. Someone with no limit, shown as {NO_LIMIT_NAME}, is never
            stopped; what they make is still counted here.
          </p>
        </div>
        <CreatorsList creators={view.creators} />
      </section>
    </>
  )
}

function RequestsSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-8">
      <span className="sr-only">Loading the requests</span>
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  )
}
