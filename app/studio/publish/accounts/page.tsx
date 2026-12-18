import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { DOCS_CONNECT_PATH } from "@/components/docs/networks"
import { AccountsManager, type ConnectableNetwork } from "@/components/publish/accounts-manager"
import { ConnectedToast } from "@/components/publish/connected-toast"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { isNetworkAvailable } from "@/lib/publish/adapters"
import { connectProblemMessage } from "@/lib/publish/connect-problems"
import { allRules, networkName } from "@/lib/publish/registry"
import { listAccounts } from "@/lib/social-accounts"

export const metadata: Metadata = { title: "Accounts" }

export default function AccountsPage({ searchParams }: PageProps<"/studio/publish/accounts">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">Accounts</h1>
        <p className="text-sm text-muted-foreground">
          The social accounts the studio can publish to for you. Their sign-ins are stored encrypted.{" "}
          <Link
            href={DOCS_CONNECT_PATH}
            className="underline underline-offset-4 outline-offset-4 outline-primary hover:text-foreground focus-visible:outline-2"
          >
            What each network needs
          </Link>
        </p>
      </div>
      <Suspense fallback={<AccountsSkeleton />}>
        <Accounts searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function Accounts({ searchParams }: Pick<PageProps<"/studio/publish/accounts">, "searchParams">) {
  const { connected, problem } = await searchParams
  const user = await requireUser("/studio/publish/accounts")
  const accounts = await listAccounts(db(), user.id)

  const networks: ConnectableNetwork[] = []
  const comingSoon: string[] = []
  for (const rules of allRules) {
    if (isNetworkAvailable(rules.id)) networks.push({ id: rules.id, name: rules.name, connect: rules.connect })
    else comingSoon.push(rules.name)
  }

  const joined = typeof connected === "string" && allRules.some((rules) => rules.id === connected) ? connected : null
  const failure = typeof problem === "string" ? connectProblemMessage(problem) : null

  return (
    <>
      {failure ? (
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertTitle>Not connected</AlertTitle>
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : joined ? (
        <ConnectedToast name={networkName(joined)} />
      ) : null}
      <AccountsManager accounts={accounts} networks={networks} comingSoon={comingSoon} />
    </>
  )
}

/* The page in outline: a card per network, each with its name, a line
   about it, and the account or the way in under that. */
function AccountsSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Loading your accounts</span>
      {Array.from({ length: 4 }, (_, card) => (
        <div key={card} className="flex flex-col gap-4 border p-4">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-full max-w-md" />
          </div>
          <div className="flex items-center gap-3 bg-muted/50 p-3">
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-3 w-40" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
