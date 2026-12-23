import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { PlugsIcon, WarningCircleIcon } from "@/components/icons"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { LocalTime } from "@/components/local-time"
import { NetworkMark } from "@/components/publish/network-mark"
import { NewPostButton } from "@/components/publish/new-post-button"
import { hidden } from "@/components/studio/hidden"
import type { ScheduleSummary } from "@/lib/posts"
import { networkName } from "@/lib/publish/registry"
import type { AccountView } from "@/lib/social-accounts"

/* Where Publish stands, on the studio's home between the welcome and the
   tools. Until an account is connected nothing can go out, so the banner
   asks for one and shows the networks it could be on. Once there is one,
   the banner is the accounts themselves, what is next on the schedule, and
   the two things to do from here: write a post, or see to the accounts. */

const ACCOUNTS = "/studio/publish/accounts"

const banner = "flex flex-col gap-5 rounded-lg border p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8"

/** Nothing is connected yet. `networks` are the ones this person can connect, so the marks are a promise the accounts page keeps. */
export function ConnectBanner({ networks }: { networks: string[] }) {
  const t = useTranslations("studio.publishStatus.connect")
  return (
    <section aria-labelledby="connect-title" className={banner}>
      <div className="flex flex-col gap-1">
        <ul aria-label={t("networks")} className="mb-2 flex items-center gap-2.5">
          {networks.map((network) => (
            <li key={network} className="flex">
              <NetworkMark network={network} className="size-5" />
              <span className="sr-only">{networkName(network)}</span>
            </li>
          ))}
        </ul>
        <h2 id="connect-title" className="text-sm font-medium">
          {t("title")}
        </h2>
        <p className="text-sm leading-relaxed text-pretty text-muted-foreground">{t("body")}</p>
      </div>
      <Button render={<Link href={ACCOUNTS} />} nativeButton={false} className="shrink-0 self-start sm:self-auto">
        <PlugsIcon data-icon="inline-start" />
        {t("action")}
      </Button>
    </section>
  )
}

/** How many accounts are shown as faces before the rest become a count. */
const FACES = 5

export function PublishingBanner({ accounts, schedule }: { accounts: AccountView[]; schedule: ScheduleSummary }) {
  const broken = accounts.filter((account) => account.status === "needs_reauth")
  const faces = accounts.slice(0, FACES)
  const rest = accounts.length - faces.length
  const t = useTranslations("studio.publishStatus")

  return (
    <section aria-labelledby="publishing-title" className={banner}>
      <div className="flex items-center gap-4">
        <ul aria-label={t("accounts")} className="flex shrink-0 -space-x-2">
          {faces.map((account) => (
            <li key={account.id} className="relative">
              <Avatar className="size-9 ring-2 ring-background">
                {account.avatarUrl ? <AvatarImage src={account.avatarUrl} alt="" /> : null}
                <AvatarFallback>{account.displayName.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              {/* The network's mark on the face's corner, in a ring of the page so it reads against any picture. */}
              <span
                aria-hidden
                className="absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full bg-background"
              >
                <NetworkMark network={account.network} className="size-3" />
              </span>
              <span className="sr-only">{t("accountOn", { name: account.displayName, network: networkName(account.network) })}</span>
            </li>
          ))}
          {rest > 0 ? (
            <li className="flex size-9 items-center justify-center rounded-full bg-muted text-xs font-medium ring-2 ring-background tabular-nums">
              {t.rich("more", { count: rest, hidden })}
            </li>
          ) : null}
        </ul>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="publishing-title" className="text-sm font-medium">
            {t("title", { count: accounts.length })}
          </h2>
          <p className="text-sm text-pretty text-muted-foreground">
            <Schedule schedule={schedule} />
          </p>
          {broken.length > 0 ? (
            <p className="flex items-start gap-1.5 text-sm text-pretty text-destructive">
              <WarningCircleIcon className="mt-0.5 size-4 shrink-0" />
              {broken.length === 1
                ? t("needsReconnecting", { name: broken[0].displayName, network: networkName(broken[0].network) })
                : t("needReconnecting", { count: broken.length })}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <NewPostButton />
        <Button variant="outline" render={<Link href={ACCOUNTS} />} nativeButton={false}>
          {t("manage")}
        </Button>
      </div>
    </section>
  )
}

/** One line on the schedule. The time is written in the reader's own zone by the browser. */
function Schedule({ schedule: { count, next } }: { schedule: ScheduleSummary }) {
  const t = useTranslations("studio.publishStatus")
  if (!next) return t("nothingScheduled")
  return t.rich("next", {
    more: Math.max(count - 1, 0),
    link: (chunks) => (
      <Link
        href={`/studio/publish/${next.id}`}
        className="font-medium text-foreground underline-offset-4 outline-offset-4 outline-primary hover:underline focus-visible:outline-2"
      >
        {chunks}
      </Link>
    ),
    time: () => <LocalTime iso={next.scheduledAt} />,
  })
}

/** The banner in outline: a face, two lines, a button. */
export function PublishStatusSkeleton() {
  const t = useTranslations("studio.publishStatus")
  return (
    <div role="status" className={banner}>
      <span className="sr-only">{t("loading")}</span>
      <div className="flex items-center gap-4">
        <Skeleton className="size-9 shrink-0 rounded-full" />
        {/* Each bar in a box of its line's full height, as the heading and the line under it have, so the banner is as tall as it will be. */}
        <div className="flex flex-col gap-0.5">
          <div className="flex h-5 items-center">
            <Skeleton className="h-4 w-44" />
          </div>
          <div className="flex h-5 items-center">
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
        </div>
      </div>
      <Skeleton className="h-8 w-28" />
    </div>
  )
}
