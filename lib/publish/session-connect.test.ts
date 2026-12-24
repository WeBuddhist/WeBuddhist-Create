import { eq } from "drizzle-orm"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { open } from "@/lib/crypto"
import { db } from "@/lib/db"
import { socialAccounts, users } from "@/lib/db/schema"
import { disconnectAccount } from "@/lib/posts"
import { connectOffered, linkAtSignIn, linkByConfirming, linkCookieName, offeredPlaces } from "@/lib/publish/session-connect"
import type { Session } from "@/lib/session"
import { listAccounts, markNeedsReauth } from "@/lib/social-accounts"
import { findOrCreateUser } from "@/lib/users"
import { fakeJwt, json, stubFetch } from "@/tests/http"

/* The link a network gives for the studio's own sign-in: made as the
   creator signs in, kept in a cookie, and used by the Accounts page to
   list and connect their spaces without a second sign-in. */

const API = "https://api.studio.example"
const person = { uid: "google-oauth2|1", email: "tenzin@example.com", name: "Tenzin Delek", picture: null }
let user: { id: string; email: string; name: string | null }

const day = 24 * 60 * 60_000
const tokens = (access = fakeJwt(new Date(Date.now() + 2 * day))) => ({
  access_token: access,
  refresh_token: fakeJwt(new Date(Date.now() + 30 * day)),
  token_type: "bearer",
})
const space = (id: string, title: string, my_role: string | null = "AUTHOR") => ({
  id,
  slug: title.toLowerCase().replace(/\s/g, "-"),
  avatar_url: null,
  metadata: [{ title, language: "en" }],
  my_role,
})
const spaces = (...groups: ReturnType<typeof space>[]) => json({ groups, total: groups.length })

beforeEach(async () => {
  vi.stubEnv("STUDIO_API_URL", API)
  await db().delete(users)
  user = await findOrCreateUser(db(), person)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
afterAll(async () => {
  await db().$client.end()
})

/** Signs in, and gives the Studio's cookie as the browser would hold it. */
async function signIn(auth = tokens()) {
  stubFetch([["firebase/exchange", json({ author_id: "author-1", status: "ACTIVE", auth })]])
  const [cookie] = await linkAtSignIn(db(), user, "id-token")
  return cookie
}

describe("signing in to the studio", () => {
  it("signs the creator in at the Studio too, and keeps that in a cookie only they can open", async () => {
    const auth = tokens()
    const cookie = await signIn(auth)
    expect(cookie.name).toBe(linkCookieName("studio"))
    // It lasts as long as the Studio's refresh token.
    expect(cookie.maxAge).toBeGreaterThan(29 * 24 * 60 * 60)
    expect(cookie.maxAge).toBeLessThanOrEqual(30 * 24 * 60 * 60)
    expect(cookie.value).not.toContain(auth.access_token)
    expect(JSON.parse(open("connect-link", cookie.value, `link:studio:${user.id}`))).toMatchObject({
      meta: { authorId: "author-1" },
      tokens: { accessToken: auth.access_token, refreshToken: auth.refresh_token },
    })
    expect(() => open("connect-link", cookie.value, "link:studio:someone-else")).toThrow()
  })

  it("makes no Studio account for a creator the Studio does not know, and drops an older link", async () => {
    const seen = stubFetch([["firebase/exchange", json({ detail: "names" }, { status: 422 })]])
    expect(await linkAtSignIn(db(), user, "id-token")).toEqual([{ name: "studio_link_studio", value: "", maxAge: 0 }])
    expect(seen).toHaveLength(1)
    expect(seen[0].body).toEqual({ firebase_token: "id-token" })
  })

  it("never stands in the way when the Studio is not answering or not set up", async () => {
    stubFetch([["firebase/exchange", json({ detail: "down" }, { status: 503 })]])
    vi.spyOn(console, "warn").mockImplementation(() => {})
    expect(await linkAtSignIn(db(), user, "id-token")).toEqual([{ name: "studio_link_studio", value: "", maxAge: 0 }])
    vi.stubEnv("STUDIO_API_URL", "")
    const seen = stubFetch([])
    expect(await linkAtSignIn(db(), user, "id-token")).toEqual([{ name: "studio_link_studio", value: "", maxAge: 0 }])
    expect(seen).toHaveLength(0)
  })

  it("gives the new tokens to the spaces already connected, mending one the Studio had turned away", async () => {
    const cookie = await signIn()
    stubFetch([["author/groups", spaces(space("s1", "Morning Practice"), space("s2", "Teachings"))]])
    await connectOffered(db(), "studio", user.id, cookie.value, ["s1", "s2"])
    const [one, two] = await listAccounts(db(), user.id)
    await markNeedsReauth(db(), one.id, "The sign-in ran out.")
    await disconnectAccount(db(), user.id, two.id)

    const later = tokens(fakeJwt(new Date(Date.now() + 3 * day)))
    await signIn(later)
    const rows = await db().select().from(socialAccounts).where(eq(socialAccounts.userId, user.id))
    const mended = rows.find((row) => row.id === one.id)!
    expect(mended.status).toBe("active")
    expect(open("tokens", mended.accessTokenEnc!, mended.id)).toBe(later.access_token)
    // A space the creator disconnected stays disconnected.
    const gone = rows.find((row) => row.id === two.id)!
    expect(gone.status).toBe("disconnected")
    expect(gone.accessTokenEnc).toBeNull()
  })
})

describe("the spaces the Accounts page lists", () => {
  it("are the ones the creator may post in and has not connected, with no sign-in asked for", async () => {
    const cookie = await signIn()
    const groups = spaces(space("s1", "Morning Practice", "OWNER"), space("s2", "Reading Group", "VIEWER"), space("s3", "Teachings"))
    const seen = stubFetch([["author/groups", groups]])
    expect(await offeredPlaces(db(), "studio", user.id, cookie.value)).toEqual([
      { externalId: "s1", displayName: "Morning Practice", handle: "morning-practice", avatarUrl: null },
      { externalId: "s3", displayName: "Teachings", handle: "teachings", avatarUrl: null },
    ])
    expect(seen.every((request) => !request.url.pathname.includes("firebase"))).toBe(true)

    const { count } = await connectOffered(db(), "studio", user.id, cookie.value, ["s1"])
    expect(count).toBe(1)
    expect((await listAccounts(db(), user.id)).map((account) => account.displayName)).toEqual(["Morning Practice"])
    expect((await offeredPlaces(db(), "studio", user.id, cookie.value))?.map((place) => place.externalId)).toEqual(["s3"])
  })

  it("are none for a creator no admin has added yet, which is not the same as having no link", async () => {
    const cookie = await signIn()
    stubFetch([["author/groups", spaces()]])
    expect(await offeredPlaces(db(), "studio", user.id, cookie.value)).toEqual([])
    expect(await offeredPlaces(db(), "studio", user.id, undefined)).toBeNull()
    expect(await offeredPlaces(db(), "studio", user.id, "v1.not.a.cookie")).toBeNull()
  })

  it("offer a disconnected space again", async () => {
    const cookie = await signIn()
    stubFetch([["author/groups", spaces(space("s1", "Morning Practice"))]])
    await connectOffered(db(), "studio", user.id, cookie.value, ["s1"])
    const [account] = await listAccounts(db(), user.id)
    await disconnectAccount(db(), user.id, account.id)
    expect((await offeredPlaces(db(), "studio", user.id, cookie.value))?.map((place) => place.externalId)).toEqual(["s1"])
    await connectOffered(db(), "studio", user.id, cookie.value, ["s1"])
    // The same row, connected again: its old posts stay attached.
    expect((await listAccounts(db(), user.id)).map((row) => row.id)).toEqual([account.id])
  })

  it("renew the Studio's access token when it has run out, and hand back the cookie that holds the new one", async () => {
    const cookie = await signIn(tokens(fakeJwt(new Date(Date.now() - 60_000))))
    const access = fakeJwt(new Date(Date.now() + 2 * day))
    const seen = stubFetch([
      ["refresh-token", json({ access_token: access, token_type: "bearer" })],
      ["author/groups", spaces(space("s1", "Morning Practice"))],
    ])
    const { renewed } = await connectOffered(db(), "studio", user.id, cookie.value, ["s1"])
    expect(seen[1].headers.get("authorization")).toBe(`Bearer ${access}`)
    expect(JSON.parse(open("connect-link", renewed!.value, `link:studio:${user.id}`)).tokens.accessToken).toBe(access)
    const [row] = await db().select().from(socialAccounts).where(eq(socialAccounts.userId, user.id))
    expect(open("tokens", row.accessTokenEnc!, row.id)).toBe(access)
    expect(row.refreshTokenEnc).not.toBeNull()
  })

  it("are not listed when the Studio no longer honours the link", async () => {
    const cookie = await signIn()
    stubFetch([["author/groups", json({ detail: "expired" }, { status: 401 })]])
    vi.spyOn(console, "warn").mockImplementation(() => {})
    expect(await offeredPlaces(db(), "studio", user.id, cookie.value)).toBeNull()
    await expect(connectOffered(db(), "studio", user.id, cookie.value, ["s1"])).rejects.toMatchObject({ code: "failed" })
  })
})

describe("connecting what was chosen", () => {
  it("takes nothing the browser says on trust", async () => {
    const cookie = await signIn()
    stubFetch([["author/groups", spaces(space("s1", "Morning Practice"), space("s2", "Reading Group", "VIEWER"))]])
    // A space the creator only reads in, and one that is not theirs at all.
    await expect(connectOffered(db(), "studio", user.id, cookie.value, ["s2", "s9"])).rejects.toMatchObject({ code: "failed" })
    await expect(connectOffered(db(), "studio", user.id, undefined, ["s1"])).rejects.toMatchObject({ code: "expired" })
    // Another creator cannot use this one's cookie.
    const other = await findOrCreateUser(db(), { ...person, uid: "google-oauth2|2", email: "pema@example.com" })
    await expect(connectOffered(db(), "studio", other.id, cookie.value, ["s1"])).rejects.toMatchObject({ code: "expired" })
    expect(await listAccounts(db(), user.id)).toEqual([])
    expect(await listAccounts(db(), other.id)).toEqual([])
  })
})

describe("a creator the Studio did not sign in with the studio", () => {
  const confirmed = (uid: string) => ({ ...person, uid }) as Session

  it("is signed in there by confirming who they are, with an account made from their name", async () => {
    const seen = stubFetch([
      [
        "firebase/exchange",
        (request) =>
          request.body && typeof request.body === "object" && "first_name" in request.body
            ? json({ author_id: "new", auth: tokens() })
            : json({ detail: "names" }, { status: 422 }),
      ],
      ["author/groups", spaces()],
    ])
    const cookie = await linkByConfirming(db(), "studio", { ...user, uid: person.uid }, confirmed(person.uid), "fresh-token")
    expect(seen[1].body).toEqual({ firebase_token: "fresh-token", first_name: "Tenzin", last_name: "Delek" })
    expect(await offeredPlaces(db(), "studio", user.id, cookie.value)).toEqual([])
  })

  it("must confirm with the account they are signed in here with", async () => {
    const seen = stubFetch([])
    await expect(
      linkByConfirming(db(), "studio", { ...user, uid: person.uid }, confirmed("google-oauth2|someone-else"), "fresh-token"),
    ).rejects.toMatchObject({ code: "different_account" })
    expect(seen).toHaveLength(0)
  })
})
