import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { CurrentUser } from "@/lib/auth"
import { askForMore } from "@/lib/credits"
import { STARTING_CREDITS } from "@/lib/credits/rules"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { findOrCreateUser } from "@/lib/users"
import { setCredits } from "@/tests/credits"

import { GET } from "./route"

/* What the sidebar is told of the caller's credits. */

let caller: CurrentUser | null
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => caller }))

const signIn = async (uid: string, email: string): Promise<CurrentUser> => {
  const row = await findOrCreateUser(db(), { uid, email, name: null, picture: null })
  return { id: row.id, email: row.email, name: row.name, picture: row.picture, timezone: row.timezone }
}

beforeEach(async () => {
  await db().delete(users)
  vi.stubEnv("ADMIN_EMAILS", "admin@example.com")
})
afterEach(() => vi.unstubAllEnvs())
afterAll(() => db().$client.end())

describe("GET /api/credits", () => {
  it("is for someone signed in", async () => {
    caller = null
    expect((await GET()).status).toBe(401)
  })

  it("tells a creator what they have left, and nothing of anyone's requests", async () => {
    caller = await signIn("uid-creator", "creator@example.com")
    await setCredits(caller.id, 3)
    await askForMore(db(), caller.id, "I teach at a nunnery school.")
    const response = await GET()
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(await response.json()).toEqual({ credits: 3, unlimited: false, admin: false, waiting: 0 })
  })

  it("tells an admin they have no limit, and how many requests wait", async () => {
    const creator = await signIn("uid-creator", "creator@example.com")
    await setCredits(creator.id, 3)
    await askForMore(db(), creator.id, "I teach at a nunnery school.")
    caller = await signIn("uid-admin", "admin@example.com")
    expect(await (await GET()).json()).toEqual({ credits: STARTING_CREDITS, unlimited: true, admin: true, waiting: 1 })
  })
})
