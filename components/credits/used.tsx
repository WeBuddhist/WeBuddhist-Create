import { useTranslations } from "next-intl"

import type { CreatorView } from "@/lib/credits"

/** What a creator has had made so far, for an admin deciding on them: each kind with its count, and what it all came to. */
export function Used({ creator }: { creator: Pick<CreatorView, "used" | "usedCredits"> }) {
  const t = useTranslations("credits.used")
  const tMade = useTranslations("credits.made")
  if (creator.used.length === 0) return <span>{t("nothing")}</span>
  return (
    <span>
      {t.rich("summary", {
        list: creator.used.map((row) => t("item", { label: tMade(row.what), count: row.count })).join(t("separator")),
        count: creator.usedCredits,
        total: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
      })}
    </span>
  )
}

/** A creator's balance in a few words, in the page's language. */
export function useBalanceInWords() {
  const t = useTranslations("credits.used")
  const tNoLimit = useTranslations("credits.noLimit")
  return (creator: Pick<CreatorView, "credits" | "unlimited">) =>
    creator.unlimited ? t("unlimited", { name: tNoLimit("name") }) : t("left", { count: creator.credits })
}
