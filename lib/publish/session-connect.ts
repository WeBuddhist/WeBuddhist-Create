import "server-only"
import { and, eq, ne } from "drizzle-orm"

import { open, seal } from "@/lib/crypto"
import type { Db } from "@/lib/db"
import { socialAccounts } from "@/lib/db/schema"
import { getAdapter } from "@/lib/publish/adapters"
import { allRules } from "@/lib/publish/registry"
import { ConnectError, type Destination, type SessionGrant } from "@/lib/publish/types"
import type { Session } from "@/lib/session"
import { renewAccounts, saveConnectedAccount } from "@/lib/social-accounts"

/* Connecting a network that takes the studio's own sign-in as its own
   (ConnectInfo of kind "session": WeBuddhist Studio).

   The creator confirms who they are in the Google or Apple window they
   signed in with, which gives the page a Firebase ID token seconds old.
   That token is checked here to be the signed-in person's, then handed to
   the network's adapter, which trades it for the network's own tokens and
   the places they may post to. Those wait in a sealed cookie, for ten
   minutes, while the creator chooses which places to connect; each chosen
   one is then saved as an account of its own, all holding the same tokens.

   The same exchange is repeated, silently, each time the creator signs in
   to the studio (app/api/session/route.ts), so that tokens the network
   never renews are replaced before they run out. */

const TEN_MINUTES = 10 * 60

export const grantCookieName = (network: string) => `studio_grant_${network}`

export const grantCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: TEN_MINUTES,
}

type Pending = { grant: SessionGrant; userId: string; expiresAt: number }

/** The networks connected this way. */
export const sessionNetworks = () => allRules.filter((rules) => rules.connect.kind === "session").map((rules) => rules.id)

function sessionAdapter(network: string) {
  const adapter = getAdapter(network)
  if (!adapter || adapter.connect.kind !== "session" || !adapter.isConfigured()) return null
  return { exchange: adapter.connect.exchange }
}

/** What the page shows while the creator chooses: never the tokens. */
export type Choice = Pick<Destination, "externalId" | "displayName" | "handle" | "avatarUrl">

/* Step one: the confirmed sign-in goes to the network. Who the token is
   for must be who is signed in here, or someone could connect another
   person's spaces to their own studio account. Returns the places to
   choose from and the cookie that holds the rest. Throws ConnectError
   with a code from lib/publish/connect-problems.ts. */
export async function beginSessionConnect(
  network: string,
  user: { id: string; uid: string; email: string; name: string | null },
  confirmed: Session,
  idToken: string,
): Promise<{ choices: Choice[]; cookie: string }> {
  const adapter = sessionAdapter(network)
  if (!adapter) throw new ConnectError("That network cannot be connected here.", "unavailable")
  if (confirmed.uid !== user.uid) {
    throw new ConnectError(
      "That is a different account from the one you are signed in here with. Confirm with the same Google or Apple account.",
      "different_account",
    )
  }
  const grant = await adapter.exchange(idToken, { email: user.email, name: user.name })
  const pending: Pending = { grant, userId: user.id, expiresAt: Date.now() + TEN_MINUTES * 1000 }
  return {
    choices: grant.destinations.map(({ externalId, displayName, handle, avatarUrl }) => ({ externalId, displayName, handle, avatarUrl })),
    cookie: seal("connect-grant", JSON.stringify(pending), `connect:${network}:${user.id}`),
  }
}

/** The grant in the cookie, when it is this person's and unexpired. */
function openGrant(network: string, userId: string, cookie: string | undefined): SessionGrant | null {
  if (!cookie) return null
  try {
    const pending = JSON.parse(open("connect-grant", cookie, `connect:${network}:${userId}`), (key, value) =>
      key.endsWith("ExpiresAt") && typeof value === "string" ? new Date(value) : value,
    ) as Pending
    return pending.userId === userId && pending.expiresAt > Date.now() ? pending.grant : null
  } catch {
    return null
  }
}

/* Step two: the chosen places become accounts. Each is saved as its own
   row with the grant's tokens; one chosen before (the same space) renews
   its row. Throws ConnectError "expired" when the cookie is gone or stale,
   and ignores a choice the grant did not offer. */
export async function finishSessionConnect(
  db: Db,
  network: string,
  userId: string,
  cookie: string | undefined,
  chosen: string[],
): Promise<number> {
  const grant = openGrant(network, userId, cookie)
  if (!grant) throw new ConnectError("The sign-in took too long, or was started in another window. Try again.", "expired")
  const picked = grant.destinations.filter((destination) => chosen.includes(destination.externalId))
  if (picked.length === 0) throw new ConnectError("Choose at least one space.", "no_spaces")
  for (const destination of picked) {
    await saveConnectedAccount(db, userId, network, { ...destination, meta: grant.meta, tokens: grant.tokens })
  }
  return picked.length
}

/* At sign-in: for each such network the creator has accounts on, the
   exchange is made again with the new ID token and the stored tokens are
   replaced on every account that is not disconnected. The tokens are the
   person's, not a space's, so a space they have since left gets them too
   and is turned away by the network when posted to, which says why.
   Nothing here stops the sign-in: a failure is logged and the stored
   tokens stay, good until they expire. */
export async function renewSessionConnections(db: Db, user: { id: string; email: string; name: string | null }, idToken: string) {
  for (const network of sessionNetworks()) {
    const adapter = sessionAdapter(network)
    if (!adapter) continue
    const rows = await db
      .select({ id: socialAccounts.id })
      .from(socialAccounts)
      .where(and(eq(socialAccounts.userId, user.id), eq(socialAccounts.network, network), ne(socialAccounts.status, "disconnected")))
    if (rows.length === 0) continue
    try {
      const grant = await adapter.exchange(idToken, { email: user.email, name: user.name })
      await renewAccounts(
        db,
        rows.map((row) => row.id),
        grant.tokens,
        grant.meta,
      )
    } catch (error) {
      console.warn(`[connect] could not renew ${network} at sign-in:`, error instanceof Error ? error.message : String(error))
    }
  }
}
