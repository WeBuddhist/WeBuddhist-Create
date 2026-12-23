import { answer, withUser } from "@/lib/api"
import { summaryOf } from "@/lib/credits"
import type { CreditsSummary } from "@/lib/credits/rules"
import { db } from "@/lib/db"

/* What the caller has left, for the studio's sidebar to show and keep
   current as things are made (components/studio/credits-rows.tsx); and
   for an admin, how many requests for more are waiting. */

export type CreditsResponse = CreditsSummary

export function GET() {
  return withUser(async (user) => answer((await summaryOf(db(), user)) satisfies CreditsResponse))
}
