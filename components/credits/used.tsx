import type { CreatorView } from "@/lib/credits"
import { creditsInWords, MADE_LABELS, NO_LIMIT_NAME } from "@/lib/credits/rules"

/** What a creator has had made so far, for an admin deciding on them: each kind with its count, and what it all came to. */
export function Used({ creator }: { creator: Pick<CreatorView, "used" | "usedCredits"> }) {
  if (creator.used.length === 0) return <span>Nothing made yet</span>
  return (
    <span>
      {creator.used.map((row) => `${MADE_LABELS[row.what]} × ${row.count.toLocaleString("en")}`).join(", ")}
      <span className="whitespace-nowrap"> ({creditsInWords(creator.usedCredits)} in all)</span>
    </span>
  )
}

/** A creator's balance in a few words. */
export const balanceInWords = (creator: Pick<CreatorView, "credits" | "unlimited">) =>
  creator.unlimited ? `${NO_LIMIT_NAME} (no limit)` : `${creditsInWords(creator.credits)} left`
