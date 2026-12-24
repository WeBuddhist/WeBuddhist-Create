import "server-only"
import { randomUUID } from "node:crypto"
import { and, asc, eq, inArray, isNotNull, lt, lte, ne, or } from "drizzle-orm"

import { open, seal } from "@/lib/crypto"
import type { Db, Executor, Tx } from "@/lib/db"
import { socialAccounts } from "@/lib/db/schema"
import { getAdapter, recheckedNetworks } from "@/lib/publish/adapters"
import { getRules } from "@/lib/publish/registry"
import { ReauthError, type AccountCheck, type ConnectedAccount, type TokenSet } from "@/lib/publish/types"

/* A creator's connected accounts. Every read and write here is scoped to
   the owner's user id; callers pass the id of the signed-in user, never one
   that came from the browser. Tokens are sealed before they reach the
   database (lib/crypto.ts, bound to the account's own row) and are opened
   in one place, getFreshAccessToken, for the worker alone. AccountView is
   what a page or the browser may see. */

export type AccountView = {
  id: string
  network: string
  displayName: string
  handle: string | null
  avatarUrl: string | null
  profileUrl: string | null
  status: "active" | "needs_reauth"
  statusReason: string | null
}

/** The accounts a creator can pick in the composer or manage, oldest first. */
export async function listAccounts(db: Db, userId: string): Promise<AccountView[]> {
  const rows = await db
    .select({
      id: socialAccounts.id,
      network: socialAccounts.network,
      displayName: socialAccounts.displayName,
      handle: socialAccounts.handle,
      avatarUrl: socialAccounts.avatarUrl,
      profileUrl: socialAccounts.profileUrl,
      status: socialAccounts.status,
      statusReason: socialAccounts.statusReason,
    })
    .from(socialAccounts)
    .where(and(eq(socialAccounts.userId, userId), ne(socialAccounts.status, "disconnected")))
    .orderBy(asc(socialAccounts.createdAt), asc(socialAccounts.externalId))
  return rows.map((row) => ({ ...row, status: row.status === "needs_reauth" ? "needs_reauth" : "active" }))
}

/** Of the ids given, those that are this creator's and can be posted to. */
export async function postableAccounts(db: Executor, userId: string, ids: string[]) {
  if (ids.length === 0) return []
  return db
    .select({ id: socialAccounts.id, network: socialAccounts.network, displayName: socialAccounts.displayName })
    .from(socialAccounts)
    .where(and(eq(socialAccounts.userId, userId), eq(socialAccounts.status, "active"), inArray(socialAccounts.id, ids)))
}

const sealedTokens = (id: string, tokens: TokenSet) => ({
  accessTokenEnc: seal("tokens", tokens.accessToken, id),
  refreshTokenEnc: tokens.refreshToken ? seal("tokens", tokens.refreshToken, id) : null,
  accessTokenExpiresAt: tokens.accessTokenExpiresAt,
  refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
})

/* Saves an account the creator has just signed in to. Connecting the same
   account again (same network, same id there) renews the row it already
   has, so its old posts stay attached; that is also how "reconnect" works. */
export async function saveConnectedAccount(db: Db, userId: string, network: string, account: ConnectedAccount) {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: socialAccounts.id })
      .from(socialAccounts)
      .where(and(eq(socialAccounts.userId, userId), eq(socialAccounts.network, network), eq(socialAccounts.externalId, account.externalId)))
      .for("update")
    const id = existing?.id ?? randomUUID()
    const values = {
      handle: account.handle,
      displayName: account.displayName,
      avatarUrl: account.avatarUrl,
      profileUrl: account.profileUrl,
      meta: account.meta,
      scopes: account.tokens.scopes ?? null,
      status: "active" as const,
      statusReason: null,
      lastRefreshedAt: new Date(),
      checkedAt: new Date(),
      updatedAt: new Date(),
      ...sealedTokens(id, account.tokens),
    }
    if (existing) await tx.update(socialAccounts).set(values).where(eq(socialAccounts.id, id))
    else await tx.insert(socialAccounts).values({ id, userId, network, externalId: account.externalId, ...values })
    return id
  })
}

/* Gives accounts new tokens from a sign-in made again (lib/publish/
   session-connect.ts): the same person's tokens on every row named, so
   the rows share them as they did when connected. An account the network
   had turned away is active again, since the sign-in is new. */
export async function renewAccounts(db: Db, accountIds: string[], tokens: TokenSet, meta: Record<string, unknown>) {
  const now = new Date()
  for (const id of accountIds) {
    await db
      .update(socialAccounts)
      .set({ ...sealedTokens(id, tokens), meta, status: "active", statusReason: null, lastRefreshedAt: now, updatedAt: now })
      .where(and(eq(socialAccounts.id, id), ne(socialAccounts.status, "disconnected")))
  }
}

/* Disconnects an account, as far as this table goes. Its tokens always go,
   and the row always stays, marked `disconnected`, because the creator's
   old posts point at it. What else goes depends on the network
   (NetworkRules.forgetsOnDisconnect):

   - YouTube: everything the network told the studio about the account
     (its id there, name, handle, picture, link, permissions), so the row
     is left nameless and connecting the same channel again starts a new
     one. `unlinkPosts` then runs, for the caller to deal with the posts
     that name the account (disconnectAccount in lib/posts.ts, the only
     caller). YouTube's developer policies require
     this when a creator withdraws access (III.D.2.3), whether in the
     studio or at Google, where the studio finds out by asking
     (lib/publish/recheck.ts).
   - Every other network: nothing more. The row keeps its name, and
     connecting the same account again renews it (saveConnectedAccount).

   What comes back tells the network that the studio's access is over,
   where it has a call for that; call it once the transaction has
   committed. Null when there was nothing to do: not this creator's
   account, or already disconnected. */
export async function forgetAccount(
  tx: Tx,
  userId: string,
  accountId: string,
  unlinkPosts: () => Promise<void>,
): Promise<(() => Promise<void>) | null> {
  const [account] = await tx
    .select()
    .from(socialAccounts)
    .where(and(eq(socialAccounts.id, accountId), eq(socialAccounts.userId, userId), ne(socialAccounts.status, "disconnected")))
    .for("update")
  if (!account) return null

  const opened = (sealed: string | null) => {
    try {
      return sealed ? open("tokens", sealed, account.id) : null
    } catch {
      return null // sealed under a key this deployment no longer has
    }
  }
  const tokens = { accessToken: opened(account.accessTokenEnc), refreshToken: opened(account.refreshTokenEnc) }
  const rules = getRules(account.network)
  const forgets = rules?.forgetsOnDisconnect === true

  await tx
    .update(socialAccounts)
    .set({
      status: "disconnected",
      statusReason: null,
      accessTokenEnc: null,
      refreshTokenEnc: null,
      accessTokenExpiresAt: null,
      refreshTokenExpiresAt: null,
      updatedAt: new Date(),
      ...(forgets
        ? {
            // This column must hold something, unique among the creator's accounts.
            externalId: `disconnected:${account.id}`,
            displayName: `Disconnected ${rules.name} account`,
            handle: null,
            avatarUrl: null,
            profileUrl: null,
            scopes: null,
            meta: {},
          }
        : {}),
    })
    .where(eq(socialAccounts.id, account.id))
  if (forgets) await unlinkPosts()

  return async () => {
    try {
      await getAdapter(account.network)?.revoke?.(tokens)
    } catch (error) {
      // The studio's copy is gone either way; the creator can still remove
      // the studio in the network's own settings.
      console.error(`[accounts] could not revoke access at ${account.network}:`, error)
    }
  }
}

export async function markNeedsReauth(db: Executor, accountId: string, reason: string) {
  await db
    .update(socialAccounts)
    .set({ status: "needs_reauth", statusReason: reason.slice(0, 500), updatedAt: new Date() })
    .where(and(eq(socialAccounts.id, accountId), eq(socialAccounts.status, "active")))
}

/** Makes the next getFreshAccessToken refresh, whatever the stored expiry says. */
export async function expireAccessToken(db: Executor, accountId: string) {
  await db
    .update(socialAccounts)
    .set({ accessTokenExpiresAt: new Date(0) })
    .where(eq(socialAccounts.id, accountId))
}

/** A token is renewed this long before it runs out, so it cannot expire
    mid-request. A network can ask for longer (NetworkAdapter.refreshAheadMs). */
const REFRESH_AHEAD_MS = 5 * 60_000

/* The account's access token, renewed first if it is about to run out.
   For the worker only. The row is locked while the network is asked for
   new tokens, so two workers never spend the same refresh token (many
   networks accept each one once). When the network says the sign-in is
   over, the account is marked and ReauthError is thrown.

   A token that cannot be renewed (the network gave nothing to renew it
   with) is used until the moment it expires. One that could not be renewed
   just now, for a passing reason, is used while it still has time on it. */
export async function getFreshAccessToken(db: Db, accountId: string, now = new Date(), force = false): Promise<string | null> {
  try {
    return await db.transaction(async (tx) => {
      const [account] = await tx.select().from(socialAccounts).where(eq(socialAccounts.id, accountId)).for("update")
      if (!account || account.status !== "active") throw new ReauthError("This account is no longer connected.")
      if (!account.accessTokenEnc) return null

      const adapter = getAdapter(account.network)
      const left = account.accessTokenExpiresAt ? account.accessTokenExpiresAt.getTime() - now.getTime() : Infinity
      const current = () => open("tokens", account.accessTokenEnc!, account.id)
      if (!force && left > (adapter?.refreshAheadMs ?? REFRESH_AHEAD_MS)) return current()

      if (!adapter?.refresh || !account.refreshTokenEnc) {
        if (left > 0) return current()
        throw new ReauthError("This account's sign-in has run out.")
      }

      let tokens: TokenSet
      try {
        tokens = await adapter.refresh({ refreshToken: open("tokens", account.refreshTokenEnc, account.id), meta: account.meta })
      } catch (error) {
        if (!(error instanceof ReauthError) && left > REFRESH_AHEAD_MS) return current()
        throw error
      }
      // Some networks send a new refresh token each time and some never do.
      const kept = tokens.refreshToken ?? open("tokens", account.refreshTokenEnc, account.id)
      await tx
        .update(socialAccounts)
        .set({
          ...sealedTokens(account.id, { ...tokens, refreshToken: kept }),
          refreshTokenExpiresAt: tokens.refreshToken ? tokens.refreshTokenExpiresAt : account.refreshTokenExpiresAt,
          lastRefreshedAt: now,
          updatedAt: now,
        })
        .where(eq(socialAccounts.id, account.id))
      return tokens.accessToken
    })
  } catch (error) {
    // Outside the transaction, so the mark survives its rollback.
    if (error instanceof ReauthError) await markNeedsReauth(db, accountId, error.message)
    throw error
  }
}

const WEEK_MS = 7 * 24 * 60 * 60_000

/* Housekeeping, run now and then by the worker. An account nobody posts
   to still has a sign-in that is quietly running out: a Threads
   token cannot be renewed once it has expired, and a refresh
   token unused for a couple of months dies too. So every account whose
   access token is inside its network's renewal window, or whose refresh
   token has a week left, is renewed here, whether or not it is posting. */
export async function refreshExpiringTokens(db: Db, now = new Date()) {
  const soon = new Date(now.getTime() + WEEK_MS + 24 * 60 * 60_000)
  const candidates = await db
    .select({
      id: socialAccounts.id,
      network: socialAccounts.network,
      accessTokenExpiresAt: socialAccounts.accessTokenExpiresAt,
      refreshTokenExpiresAt: socialAccounts.refreshTokenExpiresAt,
    })
    .from(socialAccounts)
    .where(
      and(
        eq(socialAccounts.status, "active"),
        isNotNull(socialAccounts.refreshTokenEnc),
        or(lt(socialAccounts.accessTokenExpiresAt, soon), lt(socialAccounts.refreshTokenExpiresAt, soon)),
      ),
    )
    .limit(200)

  let renewed = 0
  for (const account of candidates) {
    const adapter = getAdapter(account.network)
    if (!adapter?.refresh) continue
    const within = (date: Date | null, ms: number) => !!date && date.getTime() - now.getTime() <= ms
    // Only networks that ask for a long window are renewed on their access token's account here;
    // the rest renew in passing whenever they post.
    const due =
      (adapter.refreshAheadMs !== undefined && within(account.accessTokenExpiresAt, adapter.refreshAheadMs)) ||
      within(account.refreshTokenExpiresAt, WEEK_MS)
    if (!due) continue
    try {
      await getFreshAccessToken(db, account.id, now, true)
      renewed++
    } catch (error) {
      // A sign-in that is over has been marked; anything else is tried again next time.
      if (!(error instanceof ReauthError)) console.error(`[publish] could not renew ${account.network} account ${account.id}:`, error)
    }
  }
  return renewed
}

/* ---- Asking a network again about an account. The three steps below are
   put together by recheckAccounts (lib/publish/recheck.ts), which says
   why and how often; they are here because this file is the one that
   holds adapters and tokens. ---- */

export type AccountToRecheck = {
  id: string
  userId: string
  network: string
  externalId: string
  status: "active" | "needs_reauth"
  checkedAt: Date
}

/** The accounts, on the networks that must be asked again
    (NetworkAdapter.recheck), that are due: last checked at or before
    `since`, or already turned down by their network. The longest
    unchecked come first, so none waits behind the rest. */
export async function accountsToRecheck(db: Db, since: Date): Promise<AccountToRecheck[]> {
  const networks = recheckedNetworks()
  if (networks.length === 0) return []
  const rows = await db
    .select({
      id: socialAccounts.id,
      userId: socialAccounts.userId,
      network: socialAccounts.network,
      externalId: socialAccounts.externalId,
      status: socialAccounts.status,
      checkedAt: socialAccounts.checkedAt,
    })
    .from(socialAccounts)
    .where(
      and(
        inArray(socialAccounts.network, networks),
        ne(socialAccounts.status, "disconnected"),
        or(lte(socialAccounts.checkedAt, since), eq(socialAccounts.status, "needs_reauth")),
      ),
    )
    .orderBy(asc(socialAccounts.checkedAt))
    .limit(200)
  return rows.map((row) => ({ ...row, status: row.status === "active" ? "active" : "needs_reauth" }))
}

/* What the network says now about an account and the posts sent there.
   The token is renewed first, whatever time it has left: the renewal is
   what tells a grant that still stands from one withdrawn at the network.
   When it has been withdrawn the account is marked and ReauthError is
   thrown, as in getFreshAccessToken. */
export async function askNetworkAgain(db: Db, account: AccountToRecheck, postIds: string[], now = new Date()): Promise<AccountCheck> {
  const adapter = getAdapter(account.network)
  if (!adapter?.recheck) throw new Error(`The studio has no way to ask "${account.network}" about an account again.`)
  const accessToken = await getFreshAccessToken(db, account.id, now, true)
  return adapter.recheck({ accessToken, externalId: account.externalId, postIds })
}

/** Writes down an account as its network now describes it, and that it
    was checked. False, with nothing written, when the creator
    disconnected the account while the network was being asked. */
export async function saveAccountCheck(tx: Tx, accountId: string, account: NonNullable<AccountCheck["account"]>, now = new Date()) {
  const kept = await tx
    .update(socialAccounts)
    .set({
      handle: account.handle,
      displayName: account.displayName,
      avatarUrl: account.avatarUrl,
      profileUrl: account.profileUrl,
      checkedAt: now,
      updatedAt: now,
    })
    .where(and(eq(socialAccounts.id, accountId), ne(socialAccounts.status, "disconnected")))
    .returning({ id: socialAccounts.id })
  return kept.length > 0
}
