import { refresh } from "next/cache"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { creditsOf } from "@/lib/credits"
import { LOW_CREDITS, STARTING_CREDITS } from "@/lib/credits/rules"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { findOrCreateUser } from "@/lib/users"
import { creditsLeft, setCredits } from "@/tests/credits"

import { askForMoreAction, decideRequestAction, grantCreditsAction, setUnlimitedAction } from "./actions"

/* The credits' actions from the outside, on the real rules and a real
   database: who may call each, and what it answers. The rules themselves
   are lib/credits.ts's, tested there. */

let caller: CurrentUser | null

vi.mock("@/lib/auth", () => ({
  assertUser: async () => {
    if (!caller) throw new Error("UNAUTHENTICATED")
    return caller
  },
}))
vi.mock("next/cache", () => ({ refresh: vi.fn() }))

let creator: CurrentUser
let admin: CurrentUser

const signIn = async (uid: string, email: string): Promise<CurrentUser> => {
  const row = await findOrCreateUser(db(), { uid, email, name: null, picture: null })
  return { id: row.id, email: row.email, name: row.name, picture: row.picture, timezone: row.timezone }
}

/** The creator's request that is waiting, asked as themselves. */
async function asked() {
  caller = creator
  await setCredits(creator.id, LOW_CREDITS - 1)
  expect(await askForMoreAction("I teach at a nunnery school.")).toEqual({ ok: true })
  return (await creditsOf(db(), creator.id)).waiting!.id
}

beforeEach(async () => {
  await db().delete(users)
  vi.mocked(refresh).mockClear()
  vi.stubEnv("ADMIN_EMAILS", "admin@example.com")
  creator = await signIn("uid-creator", "creator@example.com")
  admin = await signIn("uid-admin", "admin@example.com")
  caller = creator
})
afterEach(() => vi.unstubAllEnvs())
afterAll(() => db().$client.end())

describe("the credits' actions", () => {
  it("are for someone signed in", async () => {
    caller = null
    await expect(askForMoreAction("why")).rejects.toThrow("UNAUTHENTICATED")
    await expect(decideRequestAction(creator.id, { approve: false })).rejects.toThrow("UNAUTHENTICATED")
    await expect(grantCreditsAction(creator.id, 100)).rejects.toThrow("UNAUTHENTICATED")
    await expect(setUnlimitedAction(creator.id, true)).rejects.toThrow("UNAUTHENTICATED")
  })

  it("send a creator's request, and say why one was not sent", async () => {
    const early = await askForMoreAction("I would like more.")
    expect(early).toEqual({ ok: false, message: expect.stringMatching(/once you have fewer than 30/) })
    expect(refresh).not.toHaveBeenCalled()

    await asked()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(await askForMoreAction("And again.")).toEqual({ ok: false, message: expect.stringMatching(/still with the team/) })
  })

  it("let nobody but an admin answer, add credits or lift a limit", async () => {
    const requestId = await asked()
    const only = { ok: false, message: "Only the studio's admins can do this." }
    // The creator, on their own request and their own account.
    expect(await decideRequestAction(requestId, { approve: true, credits: 5000 })).toEqual(only)
    expect(await decideRequestAction(requestId, { approve: true, unlimited: true })).toEqual(only)
    expect(await grantCreditsAction(creator.id, 5000)).toEqual(only)
    expect(await setUnlimitedAction(creator.id, true)).toEqual(only)

    expect(await creditsLeft(creator.id)).toBe(LOW_CREDITS - 1)
    expect(await creditsOf(db(), creator.id)).toMatchObject({ unlimited: false, waiting: { id: requestId } })
  })

  it("carry an admin's answer to the creator", async () => {
    const requestId = await asked()
    caller = admin
    expect(await decideRequestAction(requestId, { approve: true, credits: 200, reply: "Welcome." })).toEqual({ ok: true })
    expect(await creditsLeft(creator.id)).toBe(LOW_CREDITS - 1 + 200)
    expect((await creditsOf(db(), creator.id)).answered[0]).toMatchObject({ status: "approved", credits: 200, reply: "Welcome." })
    // Answered once.
    expect(await decideRequestAction(requestId, { approve: false })).toEqual({
      ok: false,
      message: expect.stringMatching(/answered already/),
    })
  })

  it("let an admin add, take back and lift without being asked", async () => {
    caller = admin
    expect(await grantCreditsAction(creator.id, 50, "For the retreat series.")).toEqual({ ok: true })
    expect(await creditsLeft(creator.id)).toBe(STARTING_CREDITS + 50)
    expect(await grantCreditsAction(creator.id, -20)).toEqual({ ok: true })
    expect(await creditsLeft(creator.id)).toBe(STARTING_CREDITS + 30)

    expect(await setUnlimitedAction(creator.id, true)).toEqual({ ok: true })
    expect((await creditsOf(db(), creator.id)).unlimited).toBe(true)
    expect(await setUnlimitedAction(creator.id, false)).toEqual({ ok: true })
    expect((await creditsOf(db(), creator.id)).unlimited).toBe(false)
  })

  it("refuse what they cannot read", async () => {
    caller = admin
    const not = { ok: false, message: expect.stringMatching(/not understood/) }
    expect(await grantCreditsAction("not-an-id", 10)).toEqual(not)
    expect(await grantCreditsAction(creator.id, 1.5)).toEqual(not)
    expect(await grantCreditsAction(creator.id, 1_000_000)).toEqual(not)
    expect(await decideRequestAction(creator.id, { approve: true } as never)).toEqual(not)
    expect(await creditsLeft(creator.id)).toBe(STARTING_CREDITS)
  })
})
