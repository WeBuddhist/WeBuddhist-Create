"use client"

import { Link } from "@/i18n/navigation"
import { usePathname } from "@/i18n/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { useTranslations } from "next-intl"

import type { CreditsResponse } from "@/app/api/credits/route"
import { CreditsMark } from "@/components/credits/credits-mark"
import { UsersThreeIcon } from "@/components/icons"
import { hidden } from "@/components/studio/hidden"
import { onCreditsChanged } from "@/lib/credits/changed"
import { CREDITS_ADMIN_HREF, CREDITS_HREF } from "@/lib/credits/rules"
import { cn } from "@/lib/utils"

/* The creator's credits, at the foot of the studio's sidebar: what is
   left, leading to the page where more is asked for. An admin has a
   row above it, to the requests waiting for an answer, with how many.
   The creator's row has the credits mark for its icon, in its rainbow on
   every page: the row's ground and weight say which page is the current
   one.

   What is left changes as things are made, on any page, so the rows ask
   again whenever something the studio was asked to do has settled
   (components/query-provider.tsx, lib/credits/changed.ts), on coming
   back to the tab, and every minute for work that fails later and gives
   its credits back. */

export const CREDITS_KEY = ["credits"] as const

async function fetchCredits(signal: AbortSignal): Promise<CreditsResponse> {
  const response = await fetch("/api/credits", { signal, cache: "no-store" })
  if (!response.ok) throw new Error(`Could not read the credits (${response.status})`)
  return response.json()
}

export function useCredits() {
  const client = useQueryClient()
  useEffect(() => onCreditsChanged(() => void client.invalidateQueries({ queryKey: CREDITS_KEY })), [client])
  return useQuery({
    queryKey: CREDITS_KEY,
    queryFn: ({ signal }) => fetchCredits(signal),
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  })
}

type Props = {
  /** The classes of a row of the sidebar's foot. */
  row: string
  /** Null while the address is not known (components/studio/studio-sidebar.tsx). */
  pathname: string | null
  onNavigate?: () => void
}

export function CurrentCreditsRows(props: Omit<Props, "pathname">) {
  return <CreditsRows {...props} pathname={usePathname()} />
}

export function CreditsRows({ row, pathname, onNavigate }: Props) {
  const { data } = useCredits()
  const t = useTranslations("studio.credits")
  const onAdmin = Boolean(pathname?.startsWith(CREDITS_ADMIN_HREF))
  const onCredits = pathname === CREDITS_HREF

  return (
    <>
      {/* Above the creator's own row: it arrives once the studio has said who is an admin, and the sidebar's foot grows upward, so nothing under it moves. */}
      {data?.admin ? (
        <Link href={CREDITS_ADMIN_HREF} onClick={onNavigate} aria-current={onAdmin ? "page" : undefined} className={row}>
          <UsersThreeIcon aria-hidden className={cn("size-4 shrink-0", onAdmin ? "text-primary" : "text-muted-foreground")} />
          {t("requests")}
          {data.waiting > 0 ? (
            <span className="ms-auto bg-primary/10 px-1.5 py-px text-[0.6875rem] leading-4 font-medium text-primary tabular-nums">
              {t.rich("waiting", { count: data.waiting, hidden })}
            </span>
          ) : null}
        </Link>
      ) : null}
      <Link href={CREDITS_HREF} onClick={onNavigate} aria-current={onCredits ? "page" : undefined} className={row}>
        <CreditsMark aria-hidden className="size-4 shrink-0" />
        {t("label")}
        {data ? (
          <span
            className={cn(
              "ms-auto text-xs tabular-nums",
              !data.unlimited && data.credits === 0 ? "font-medium text-destructive" : "text-muted-foreground",
            )}
          >
            {/* The name for no limit is each language's own here (lib/credits/rules.ts has the English, NO_LIMIT_NAME), with what it means for anyone who cannot see how it is set. */}
            {data.unlimited ? t.rich("unlimited", { hidden }) : t.rich("left", { count: data.credits, hidden })}
          </span>
        ) : null}
      </Link>
    </>
  )
}
