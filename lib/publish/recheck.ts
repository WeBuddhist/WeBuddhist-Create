import "server-only"

import type { Db } from "@/lib/db"
import { disconnectAccount, forgetLostPosts, sentPostIds } from "@/lib/posts"
import { ReauthError } from "@/lib/publish/types"
import { accountsToRecheck, askNetworkAgain, saveAccountCheck, type AccountToRecheck } from "@/lib/social-accounts"

/* Housekeeping for the networks that let the studio keep what they told
   it only on conditions (an adapter with `recheck`; YouTube alone). Run
   hourly by the worker's clock (lib/publish/ticker.ts). YouTube's
   developer policies ask three things, and this is where each is done:

   - Keep confirming that the studio's access stands, and when a creator
     has removed it at Google (security.google.com), delete what the
     studio holds from YouTube about them, as soon as possible and within
     30 days (III.D.2.3). So once a day each channel's token is renewed,
     which is the question "is the grant still there?", and a channel
     Google no longer accepts is disconnected on the spot.
   - Keep nothing from YouTube for more than 30 days unless it has been
     read again (III.E.4.c). So the same daily visit reads the channel
     and the videos uploaded to it again, and writes down what changed.
   - Whatever could not be read again in that time is deleted. So a
     channel whose check has failed for FORGET_AFTER_MS is disconnected
     too, whatever the reason.

   "Disconnected" is disconnectAccount (lib/posts.ts), the same thing the
   creator's own Disconnect button does, drafts and all: there is one
   rule for a YouTube channel the studio may no longer hold.

   The privacy policy promises all of this in these words
   (app/[locale]/(legal)/privacy/page.tsx); change them together. */

const DAY_MS = 24 * 60 * 60_000
/** How long a check is good for. */
export const RECHECK_EVERY_MS = DAY_MS
/** How long what a network said may be kept without a check that worked.
    YouTube allows 30 calendar days; this pass runs hourly, so 29 keeps
    the studio inside them. */
export const FORGET_AFTER_MS = 29 * DAY_MS

const SIGN_IN_OVER = "the network no longer accepts its sign-in"

export type RecheckSummary = { checked: number; forgotten: number }

export async function recheckAccounts(db: Db, now = new Date()): Promise<RecheckSummary> {
  const summary: RecheckSummary = { checked: 0, forgotten: 0 }
  for (const account of await accountsToRecheck(db, new Date(now.getTime() - RECHECK_EVERY_MS))) {
    let lost: string | null
    try {
      lost = await check(db, account, now)
    } catch (error) {
      if (error instanceof ReauthError) lost = SIGN_IN_OVER
      else if (now.getTime() - account.checkedAt.getTime() >= FORGET_AFTER_MS) lost = "it could not be checked for 29 days"
      else {
        // Passing, as far as anyone can tell: the next pass asks again.
        console.error(`[accounts] could not check ${account.network} account ${account.id}:`, error)
        continue
      }
    }
    if (!lost) {
      summary.checked++
      continue
    }
    try {
      await disconnectAccount(db, account.userId, account.id)
      console.log(`[accounts] disconnected ${account.network} account ${account.id}: ${lost}`)
      summary.forgotten++
    } catch (error) {
      // Still due, so the next pass tries again.
      console.error(`[accounts] could not disconnect ${account.network} account ${account.id}:`, error)
    }
  }
  return summary
}

/* Asks the network about one account and writes down the answer. What
   comes back is why the account must be forgotten, or null when it was
   checked and stays. Throws when the network could not be asked. */
async function check(db: Db, account: AccountToRecheck, now: Date): Promise<string | null> {
  // One that needs reconnecting has already been turned down by the network.
  if (account.status !== "active") return SIGN_IN_OVER
  const asked = await sentPostIds(db, account.id)
  const said = await askNetworkAgain(db, account, asked, now)
  const described = said.account
  if (!described) return "the network no longer has the account"

  const gone = asked.filter((id) => !said.postIds.includes(id))
  await db.transaction(async (tx) => {
    if (await saveAccountCheck(tx, account.id, described, now)) await forgetLostPosts(tx, account.id, gone)
  })
  return null
}
