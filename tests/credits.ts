import { eq } from "drizzle-orm"

import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"

/* A creator's credits, for the tests of whatever spends them. */

/** What the creator has left. */
export const creditsLeft = async (userId: string) =>
  (await db().select({ credits: users.credits }).from(users).where(eq(users.id, userId)))[0].credits

/** Leaves the creator with exactly this many. */
export const setCredits = async (userId: string, credits: number) => {
  await db().update(users).set({ credits }).where(eq(users.id, userId))
}
