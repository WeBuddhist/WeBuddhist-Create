import "server-only"
import { and, eq, ne } from "drizzle-orm"

import { isCryptoConfigured, open, seal } from "@/lib/crypto"
import type { Db } from "@/lib/db"
import { socialAccounts } from "@/lib/db/schema"
import { getAdapter } from "@/lib/publish/adapters"
import { allRules } from "@/lib/publish/registry"
import { ConnectError, type Destination, type SessionLink } from "@/lib/publish/types"
import type { Session } from "@/lib/session"
import { renewAccounts, saveConnectedAccount } from "@/lib/social-accounts"

/* Connecting a network that takes the studio's own sign-in as its own
   (ConnectInfo of kind "session": WeBuddhist Studio).

   Signing in to the studio is the sign-in to such a network too. The
   Firebase ID token the creator signs in with, while it is seconds old,
   is handed to the network's adapter, which trades it for the network's
   own tokens (app/api/session/route.ts). Those are the link: they are
   kept in a sealed cookie beside the session's, for as long as the
   network honours them, and they replace the tokens on every account the
   creator already has there, which the network itself never renews.

   With the link, the Accounts page asks the network which places the
   creator may post to and lists the ones not connected yet. Each one
   they choose is saved as an account of its own, all holding the link's
   tokens. Nobody is asked to sign in a second time.

   A creator with no link (the network did not know them when they signed
   in, or was not answering) can make one from the Accounts page by
   confirming who they are in the window they signed in with; that is the
   one place an account is made for them at the network. */

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60_000
/** A token is renewed this long before it runs out. */
const RENEW_AHEAD_MS = 60_000
/** A cookie larger than this is not kept by every browser. */
const COOKIE_LIMIT = 3800

/** A cookie to set as it stands: with no value and no age, one to drop. */
export type LinkCookie = { name: string; value: string; maxAge: number }

export const linkCookieName = (network: string) => `studio_link_${network}`

export const linkCookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge,
})

/** The networks connected this way. */
export const sessionNetworks = () => allRules.filter((rules) => rules.connect.kind === "session").map((rules) => rules.id)

const dropped = (network: string): LinkCookie => ({ name: linkCookieName(network), value: "", maxAge: 0 })

function sessionAdapter(network: string) {
  const adapter = getAdapter(network)
  if (!adapter || adapter.connect.kind !== "session" || !adapter.isConfigured()) return null
  return { exchange: adapter.connect.exchange, destinations: adapter.connect.destinations, refresh: adapter.refresh }
}

/* The link as a cookie, bound to the person it is for: opened for anyone
   else it fails. It lasts as long as the network's refresh token does. */
function sealed(network: string, userId: string, link: SessionLink): LinkCookie {
  const until = link.tokens.refreshTokenExpiresAt?.getTime() ?? Date.now() + THIRTY_DAYS_MS
  const value = seal("connect-link", JSON.stringify(link), `link:${network}:${userId}`)
  if (value.length > COOKIE_LIMIT) {
    console.warn(`[connect] the link to ${network} is too large for a cookie`)
    return dropped(network)
  }
  return { name: linkCookieName(network), value, maxAge: Math.max(0, Math.floor((until - Date.now()) / 1000)) }
}

/** The link in the cookie, when it is this person's. */
function opened(network: string, userId: string, cookie: string | undefined): SessionLink | null {
  if (!cookie) return null
  try {
    return JSON.parse(open("connect-link", cookie, `link:${network}:${userId}`), (key, value) =>
      key.endsWith("ExpiresAt") && typeof value === "string" ? new Date(value) : value,
    ) as SessionLink
  } catch {
    return null
  }
}

/* The link's tokens go to every account of the creator's there that is
   not disconnected, so the rows share them as they did when connected.
   The tokens are the person's, not a space's, so a space they have since
   left gets them too and is turned away by the network when posted to,
   which says why. */
async function renewRows(db: Db, network: string, userId: string, link: SessionLink) {
  const rows = await db
    .select({ id: socialAccounts.id })
    .from(socialAccounts)
    .where(and(eq(socialAccounts.userId, userId), eq(socialAccounts.network, network), ne(socialAccounts.status, "disconnected")))
  if (rows.length === 0) return
  await renewAccounts(
    db,
    rows.map((row) => row.id),
    link.tokens,
    link.meta,
  )
}

/* At sign-in: each such network is asked to take the new ID token as its
   own sign-in. Where it does, the creator's accounts there get the new
   tokens and the link's cookie is returned to be set; where it does not
   (it does not know the person, will not sign them in, or is not
   answering), the cookie returned drops any link an earlier sign-in left.
   No account is made at the network for someone it does not know: they
   have only signed in here. Nothing in this stops the sign-in. */
export async function linkAtSignIn(db: Db, user: { id: string }, idToken: string): Promise<LinkCookie[]> {
  const cookies: LinkCookie[] = []
  for (const network of sessionNetworks()) {
    const adapter = sessionAdapter(network)
    if (!adapter || !isCryptoConfigured()) {
      cookies.push(dropped(network))
      continue
    }
    try {
      const link = await adapter.exchange(idToken, null)
      await renewRows(db, network, user.id, link)
      cookies.push(sealed(network, user.id, link))
    } catch (error) {
      cookies.push(dropped(network))
      // A person the network does not have is no fault; anything else is worth a line.
      if (!(error instanceof ConnectError)) {
        console.warn(`[connect] could not link ${network} at sign-in:`, error instanceof Error ? error.message : String(error))
      }
    }
  }
  return cookies
}

/* From the Accounts page, for a creator with no link: they have confirmed
   who they are in the window they signed in with, and the ID token from
   it goes to the network. Who the token is for must be who is signed in
   here, or someone could link another person's spaces to their own studio
   account. Here the network may make an account for them, since they
   asked. Throws ConnectError with a code from lib/publish/connect-problems.ts. */
export async function linkByConfirming(
  db: Db,
  network: string,
  user: { id: string; uid: string; email: string; name: string | null },
  confirmed: Session,
  idToken: string,
): Promise<LinkCookie> {
  const adapter = sessionAdapter(network)
  if (!adapter) throw new ConnectError("That network cannot be connected here.", "unavailable")
  if (confirmed.uid !== user.uid) {
    throw new ConnectError(
      "That is a different account from the one you are signed in here with. Confirm with the same Google or Apple account.",
      "different_account",
    )
  }
  const link = await adapter.exchange(idToken, { email: user.email, name: user.name })
  await renewRows(db, network, user.id, link)
  return sealed(network, user.id, link)
}

/* The link with an access token that still has time on it. The network's
   refresh token renews one that has run out; `renewed` is then the cookie
   to set in its place, where the caller can set one. Null when there is
   no link; throws what the adapter throws when the network refuses. */
async function freshLink(network: string, userId: string, cookie: string | undefined) {
  const adapter = sessionAdapter(network)
  const link = adapter ? opened(network, userId, cookie) : null
  if (!adapter || !link) return null
  const left = link.tokens.accessTokenExpiresAt ? link.tokens.accessTokenExpiresAt.getTime() - Date.now() : Infinity
  if (left > RENEW_AHEAD_MS || !adapter.refresh || !link.tokens.refreshToken) return { adapter, link, renewed: null }
  const tokens = await adapter.refresh({ refreshToken: link.tokens.refreshToken, meta: link.meta })
  const renewed: SessionLink = {
    ...link,
    tokens: {
      ...tokens,
      // Some networks send a new refresh token each time and some never do.
      refreshToken: tokens.refreshToken ?? link.tokens.refreshToken,
      refreshTokenExpiresAt: tokens.refreshToken ? tokens.refreshTokenExpiresAt : link.tokens.refreshTokenExpiresAt,
    },
  }
  return { adapter, link: renewed, renewed: sealed(network, userId, renewed) }
}

const connectedIds = async (db: Db, network: string, userId: string) =>
  (
    await db
      .select({ externalId: socialAccounts.externalId })
      .from(socialAccounts)
      .where(and(eq(socialAccounts.userId, userId), eq(socialAccounts.network, network), ne(socialAccounts.status, "disconnected")))
  ).map((row) => row.externalId)

/** What the page shows of a place to connect: never the tokens. */
export type Choice = Pick<Destination, "externalId" | "displayName" | "handle" | "avatarUrl">

/* For the Accounts page: the places the creator may post to at a linked
   network that are not connected yet, which can be none. Null when there
   is no link to ask with, or the network would not say; the page then
   offers the way to make one. */
export async function offeredPlaces(db: Db, network: string, userId: string, cookie: string | undefined): Promise<Choice[] | null> {
  try {
    const fresh = await freshLink(network, userId, cookie)
    if (!fresh) return null
    const [places, connected] = await Promise.all([
      fresh.adapter.destinations(fresh.link.tokens.accessToken),
      connectedIds(db, network, userId),
    ])
    return places
      .filter((place) => !connected.includes(place.externalId))
      .map(({ externalId, displayName, handle, avatarUrl }) => ({ externalId, displayName, handle, avatarUrl }))
  } catch (error) {
    console.warn(`[connect] could not list the places at ${network}:`, error instanceof Error ? error.message : String(error))
    return null
  }
}

/* The chosen places become accounts. The network is asked again which
   places the link may post to, so nothing the browser sent is taken on
   trust; each chosen one is saved as its own row with the link's tokens,
   and one connected before (the same space) renews its row. Returns how
   many were connected, and the link's cookie when its token was renewed
   on the way. Throws ConnectError: "expired" when the link is gone. */
export async function connectOffered(
  db: Db,
  network: string,
  userId: string,
  cookie: string | undefined,
  chosen: string[],
): Promise<{ count: number; renewed: LinkCookie | null }> {
  let fresh: Awaited<ReturnType<typeof freshLink>>
  let places: Destination[]
  try {
    fresh = await freshLink(network, userId, cookie)
    places = fresh ? await fresh.adapter.destinations(fresh.link.tokens.accessToken) : []
  } catch (error) {
    throw new ConnectError(`The network did not answer (${error instanceof Error ? error.message : String(error)}). Try again.`, "failed")
  }
  if (!fresh) throw new ConnectError("The studio's sign-in there has run out. Try again.", "expired")
  const picked = places.filter((place) => chosen.includes(place.externalId))
  if (picked.length === 0) throw new ConnectError("Those spaces are no longer open to you. Try again.", "failed")
  for (const place of picked) {
    await saveConnectedAccount(db, userId, network, { ...place, meta: fresh.link.meta, tokens: fresh.link.tokens })
  }
  return { count: picked.length, renewed: fresh.renewed }
}
