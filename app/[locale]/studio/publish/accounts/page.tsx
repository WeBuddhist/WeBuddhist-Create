import type { Metadata } from "next"
import { Link } from "@/i18n/navigation"
import { cookies } from "next/headers"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"

import { WarningCircleIcon } from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { DOCS_CONNECT_PATH } from "@/components/docs/networks"
import { AccountsManager, type ConnectableNetwork } from "@/components/publish/accounts-manager"
import { ConnectedToast } from "@/components/publish/connected-toast"
import { getSessionUser, requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { isNetworkAvailable } from "@/lib/publish/adapters"
import { connectProblems, type ConnectProblem } from "@/lib/publish/connect-problems"
import { allRules, networkName } from "@/lib/publish/registry"
import { linkCookieName, sessionNetworks, syncPlaces, type Choice } from "@/lib/publish/session-connect"
import { listAccounts } from "@/lib/social-accounts"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("publish.accountsPage")
  return { title: t("metaTitle") }
}

export default function AccountsPage({ searchParams }: PageProps<"/[locale]/studio/publish/accounts">) {
  const t = useTranslations("publish.accountsPage")
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">
          {t.rich("intro", {
            link: (chunks) => (
              <Link
                href={DOCS_CONNECT_PATH}
                className="underline underline-offset-4 outline-offset-4 outline-primary hover:text-foreground focus-visible:outline-2"
              >
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
      <Suspense fallback={<AccountsSkeleton />}>
        <Accounts searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function Accounts({ searchParams }: Pick<PageProps<"/[locale]/studio/publish/accounts">, "searchParams">) {
  const { connected, problem } = await searchParams
  const user = await requireUser("/studio/publish/accounts")
  const session = await getSessionUser()
  // For a network that takes the studio's own sign-in: the window to open again, and whose account to offer in it.
  const signer = session?.provider ? { provider: session.provider, email: session.email } : null
  // Such a network signed the creator in as they signed in here, so it can be asked now where they may post:
  // a space they were added to since is connected before the accounts are read, and one they disconnected is offered again.
  const jar = await cookies()
  const offers: Record<string, Choice[]> = {}
  for (const network of sessionNetworks()) {
    if (!isNetworkAvailable(network)) continue
    const places = await syncPlaces(db(), network, user.id, jar.get(linkCookieName(network))?.value)
    if (places) offers[network] = places
  }
  const accounts = await listAccounts(db(), user.id)

  const networks: ConnectableNetwork[] = []
  const comingSoon: string[] = []
  for (const rules of allRules) {
    if (isNetworkAvailable(rules.id)) networks.push({ id: rules.id, name: rules.name, connect: rules.connect })
    else comingSoon.push(rules.name)
  }

  const joined = typeof connected === "string" && allRules.some((rules) => rules.id === connected) ? connected : null
  const t = await getTranslations("publish.accountsPage")
  // What went wrong, by the code in the address: the words are the studio's own
  // (lib/publish/connect-problems.ts), said in the page's language; an unknown code gets the general ones.
  const problems = await getTranslations("publish.connectProblems")
  const code: ConnectProblem | null =
    typeof problem !== "string" ? null : Object.hasOwn(connectProblems, problem) ? (problem as ConnectProblem) : "failed"
  const failure = code === null ? null : problems.has(code) ? problems(code) : connectProblems[code]

  return (
    <>
      {failure ? (
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertTitle>{t("notConnected")}</AlertTitle>
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : joined ? (
        <ConnectedToast name={networkName(joined)} />
      ) : null}
      <AccountsManager accounts={accounts} networks={networks} comingSoon={comingSoon} offers={offers} signer={signer} />
    </>
  )
}

/* The page in outline: a card per network, each with its name, a line
   about it, and the account or the way in under that. */
function AccountsSkeleton() {
  const t = useTranslations("publish.accountsPage")
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">{t("loading")}</span>
      {Array.from({ length: 4 }, (_, card) => (
        <div key={card} className="flex flex-col gap-4 rounded-lg border p-4">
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
