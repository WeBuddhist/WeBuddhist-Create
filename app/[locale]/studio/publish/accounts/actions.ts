"use server"

import { refresh } from "next/cache"
import { cookies } from "next/headers"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import type { ActionResult } from "@/app/[locale]/studio/publish/actions"
import { assertUser, getSessionUser } from "@/lib/auth"
import { isCryptoConfigured } from "@/lib/crypto"
import { db } from "@/lib/db"
import { disconnectAccount } from "@/lib/posts"
import { getAdapter, isNetworkAvailable } from "@/lib/publish/adapters"
import { connectProblems } from "@/lib/publish/connect-problems"
import { connectOffered, linkByConfirming, linkCookieName, linkCookieOptions } from "@/lib/publish/session-connect"
import { ConnectError } from "@/lib/publish/types"
import { SessionRefused, verifyFreshIdToken } from "@/lib/session"
import { saveConnectedAccount } from "@/lib/social-accounts"

/* Connecting an account with credentials the network issued (Bluesky's
   app password), connecting a network that takes the studio's own sign-in
   as its own (WeBuddhist Studio), and disconnecting any account. Networks
   that send the creator to their own sign-in page go through /api/connect
   instead. */

const credentials = z.record(z.string().max(40), z.string().max(500))

export async function connectWithCredentialsAction(network: string, values: Record<string, string>): Promise<ActionResult> {
  const user = await assertUser()
  const adapter = getAdapter(network)
  if (!adapter || adapter.connect.kind !== "credentials" || !isNetworkAvailable(network)) {
    return { ok: false, message: (await getTranslations("publish.connectProblems"))("unavailable") }
  }
  if (!isCryptoConfigured()) {
    return { ok: false, message: (await getTranslations("publish.actions"))("noEncryptionKey") }
  }
  try {
    const account = await adapter.connect.connect(credentials.parse(values))
    await saveConnectedAccount(db(), user.id, network, account)
  } catch (error) {
    if (error instanceof ConnectError) return { ok: false, message: error.message }
    if (error instanceof z.ZodError) return { ok: false, message: (await getTranslations("publish.actions"))("notUnderstood") }
    throw error
  }
  refresh()
  return { ok: true }
}

/** Why a connection was refused, in the page's language: the studio's own
    words for the code (lib/publish/connect-problems.ts), or the refusal's
    own words when it has no code the messages know. */
async function refusal(error: ConnectError) {
  const problems = await getTranslations("publish.connectProblems")
  return Object.hasOwn(connectProblems, error.code) && problems.has(error.code as keyof typeof connectProblems)
    ? problems(error.code as keyof typeof connectProblems)
    : error.message
}

/* Connecting places at a network that takes the studio's own sign-in as
   its own. The creator was signed in there as they signed in here, so the
   page has listed the places they may post to; the ones they chose come
   here and become connected accounts (lib/publish/session-connect.ts). */
export async function connectOfferedAction(network: string, chosen: string[]): Promise<ActionResult> {
  const user = await assertUser()
  const adapter = getAdapter(network)
  if (!adapter || adapter.connect.kind !== "session" || !isNetworkAvailable(network)) {
    return { ok: false, message: (await getTranslations("publish.connectProblems"))("unavailable") }
  }
  if (!isCryptoConfigured()) return { ok: false, message: (await getTranslations("publish.actions"))("noEncryptionKey") }
  const ids = z.array(z.string().min(1).max(200)).min(1).max(200).safeParse(chosen)
  if (!ids.success) return { ok: false, message: (await getTranslations("publish.actions"))("notUnderstood") }
  const jar = await cookies()
  try {
    const { renewed } = await connectOffered(db(), network, user.id, jar.get(linkCookieName(network))?.value, ids.data)
    if (renewed) jar.set(renewed.name, renewed.value, linkCookieOptions(renewed.maxAge))
  } catch (error) {
    if (!(error instanceof ConnectError)) throw error
    // The page shows what is true now: the list again, or the way to sign in there.
    refresh()
    return { ok: false, message: await refusal(error) }
  }
  refresh()
  return { ok: true }
}

/* For a creator the network did not sign in as they signed in here (it
   did not know them yet, or was not answering): the ID token from the
   window they have just confirmed themselves in goes to the network, and
   its sign-in is kept as it would have been at sign-in. The page then
   lists their places like anyone else's. */
export async function linkByConfirmingAction(network: string, idToken: string): Promise<ActionResult> {
  const user = await assertUser()
  const session = await getSessionUser()
  const adapter = getAdapter(network)
  if (!session || !adapter || adapter.connect.kind !== "session" || !isNetworkAvailable(network)) {
    return { ok: false, message: (await getTranslations("publish.connectProblems"))("unavailable") }
  }
  if (!isCryptoConfigured()) return { ok: false, message: (await getTranslations("publish.actions"))("noEncryptionKey") }
  const token = z.string().min(1).max(8192).safeParse(idToken)
  if (!token.success) return { ok: false, message: (await getTranslations("publish.actions"))("notUnderstood") }

  try {
    const confirmed = await verifyFreshIdToken(token.data)
    const link = await linkByConfirming(db(), network, { ...user, uid: session.uid }, confirmed, token.data)
    ;(await cookies()).set(link.name, link.value, linkCookieOptions(link.maxAge))
  } catch (error) {
    if (error instanceof SessionRefused) return { ok: false, message: (await getTranslations("publish.connectProblems"))("expired") }
    if (error instanceof ConnectError) return { ok: false, message: await refusal(error) }
    throw error
  }
  refresh()
  return { ok: true }
}

export async function disconnectAccountAction(accountId: string): Promise<ActionResult> {
  const user = await assertUser()
  const parsed = z.uuid().safeParse(accountId)
  if (!parsed.success) return { ok: false, message: (await getTranslations("publish.actions"))("notUnderstood") }
  await disconnectAccount(db(), user.id, parsed.data)
  refresh()
  return { ok: true }
}
