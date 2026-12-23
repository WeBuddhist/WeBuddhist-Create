import "server-only"
import { and, desc, eq, inArray, sql } from "drizzle-orm"

import type { Db, Executor } from "@/lib/db"
import { creditEvents, creditRequests, users } from "@/lib/db/schema"
import {
  creditsInWords,
  isMade,
  LOW_CREDITS,
  MAX_GRANT,
  MAX_REASON_LENGTH,
  MAX_REPLY_LENGTH,
  PRICES,
  type CreditsSummary,
  type Made,
  type RequestStatus,
  type Standing,
} from "@/lib/credits/rules"

/* A creator's credits. Every read and write of `users.credits`,
   `credit_events` and `credit_requests` is here.

   Spending. Whatever asks something of the AI calls `charge` as it
   begins, in the same breath as it opens its row (lib/scripts.ts,
   lib/frames.ts and the rest): the credits leave the balance then, so
   that work started twice at once cannot both slip under it, and a
   creator who cannot afford the work is told before it starts
   (OutOfCredits). When the work fails, whatever recorded the failure calls
   `refund` with the same row's id and the credits come back. A refund
   names the spend it returns and a spend has one refund at most, so
   calling it twice returns nothing twice.

   What is not returned: work that was cut off without recording its own
   failure (the service restarted under it) and reads as failed only by
   its age. An admin adds those back by hand.

   No limit. An admin (ADMIN_EMAILS) and anyone an admin has lifted the
   limit for are never refused and never charged; what they make is still
   written down, with `counted` false, so the team can see what it came
   to.

   More. A creator who is running low asks with a reason (`askForMore`);
   an admin reads it and answers by hand (`decide`), because credits go to
   the organisation's partners and the studio charges nobody. An admin can
   also add credits to anyone, or lift their limit, without being asked
   (`grant`, `setUnlimited`). */

/** The creator has too few credits for what they asked. Its message is for them to read. */
export class OutOfCredits extends Error {
  constructor(message: string) {
    super(message)
    this.name = "OutOfCredits"
  }
}

/** A refusal the creator, or the admin, should read, as opposed to a bug. */
export class CreditError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CreditError"
  }
}

/** The people who answer requests, by their sign-in's address: ADMIN_EMAILS, separated by commas. */
export function isAdmin(email: string): boolean {
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((address) => address.trim().toLowerCase())
    .filter(Boolean)
  return admins.includes(email.trim().toLowerCase())
}

const standing = (row: { email: string; credits: number; creditsUnlimited: boolean }): Standing => ({
  credits: Math.max(0, row.credits),
  unlimited: row.creditsUnlimited || isAdmin(row.email),
})

/** What the creator has, and whether they have a limit at all. */
export async function standingOf(db: Executor, userId: string): Promise<Standing> {
  const [row] = await db
    .select({ email: users.email, credits: users.credits, creditsUnlimited: users.creditsUnlimited })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!row) throw new Error(`credits: no user ${userId}`)
  return standing(row)
}

const tooFew = (needed: number, has: number) =>
  new OutOfCredits(
    has <= 0
      ? `You have no credits left, and this takes ${needed}. Ask for more on the Credits page.`
      : `This takes ${creditsInWords(needed)} and you have ${has} left. Ask for more on the Credits page.`,
  )

/** Refuses, with OutOfCredits, a creator who could not pay `credits`. Takes nothing: for asking before a long upload, ahead of the charge. */
export async function assertCanAfford(db: Executor, userId: string, credits: number) {
  const has = await standingOf(db, userId)
  if (!has.unlimited && has.credits < credits) throw tooFew(credits, has.credits)
}

export type Spend = {
  what: Made
  /** The row it pays for, which a refund is asked for by. */
  ref: string
  /** What it takes, when that is not the list's price: a transcript, by its length. */
  credits?: number
}

const priceOf = (spend: Spend) => {
  const credits = spend.credits ?? (spend.what === "transcript" ? undefined : PRICES[spend.what])
  if (credits === undefined || !Number.isInteger(credits) || credits < 0) throw new Error(`credits: ${spend.what} has no price`)
  return credits
}

/* Takes what `spends` come to from the creator's credits, all of it or
   none: a creator who has too few is refused with OutOfCredits and
   nothing is taken. Give it the transaction the work's own rows are
   written in, so that a refusal leaves no row behind and a row that could
   not be written takes no credits. */
export async function charge(db: Executor, userId: string, spends: Spend[], now = new Date()) {
  if (spends.length === 0) return
  const total = spends.reduce((sum, spend) => sum + priceOf(spend), 0)
  await db.transaction(async (tx) => {
    // Two requests from the same creator take turns here, so both cannot be paid for with the same credits.
    const [row] = await tx
      .select({ email: users.email, credits: users.credits, creditsUnlimited: users.creditsUnlimited })
      .from(users)
      .where(eq(users.id, userId))
      .for("update")
    if (!row) throw new Error(`credits: no user ${userId}`)
    const has = standing(row)
    if (!has.unlimited) {
      if (has.credits < total) throw tooFew(total, has.credits)
      await tx
        .update(users)
        .set({ credits: sql`${users.credits} - ${total}` })
        .where(eq(users.id, userId))
    }
    await tx.insert(creditEvents).values(
      spends.map((spend, place) => ({
        userId,
        kind: "spend",
        credits: -priceOf(spend),
        counted: !has.unlimited,
        what: spend.what,
        ref: spend.ref,
        // A millisecond apart, in the order given: a refund returns the last of them first.
        createdAt: new Date(now.getTime() + place),
      })),
    )
  })
}

/* Returns what was last spent on `ref` and has not been returned yet: the
   last `spends` of them (one, unless the work was charged as several).
   Answers with the credits that went back to the balance. Call it where a
   failure is recorded, and only when that record was a real change, so
   that an earlier spend on the same row, for work that did succeed, is
   left alone. */
export async function refund(db: Executor, ref: string, spends = 1, now = new Date()): Promise<number> {
  return db.transaction(async (tx) => {
    const returned = sql`(select ${creditEvents.refundOf} from ${creditEvents} where ${creditEvents.refundOf} is not null)`
    const last = await tx
      .select()
      .from(creditEvents)
      .where(and(eq(creditEvents.ref, ref), eq(creditEvents.kind, "spend"), sql`${creditEvents.id} not in ${returned}`))
      .orderBy(desc(creditEvents.createdAt))
      .limit(spends)
      .for("update")
    let back = 0
    for (const spend of last) {
      const [given] = await tx
        .insert(creditEvents)
        .values({
          userId: spend.userId,
          kind: "refund",
          credits: -spend.credits,
          counted: spend.counted,
          what: spend.what,
          ref,
          refundOf: spend.id,
          createdAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: creditEvents.id })
      if (!given || !spend.counted) continue
      await tx
        .update(users)
        .set({ credits: sql`${users.credits} + ${-spend.credits}` })
        .where(eq(users.id, spend.userId))
      back += -spend.credits
    }
    return back
  })
}

/** The same, for a caller that must not fail because a refund did: what went wrong is logged, for an admin to put right. */
export async function refundQuietly(db: Executor, ref: string, spends = 1) {
  try {
    await refund(db, ref, spends)
  } catch (error) {
    console.error(`credits: could not return the credits spent on ${ref}`, error)
  }
}

/* ---------- asking for more ---------- */

export type RequestView = {
  id: string
  reason: string
  status: RequestStatus
  /** What was added, when it was approved with credits. */
  credits: number | null
  /** True when it was approved by lifting the limit. */
  lifted: boolean
  reply: string | null
  askedAt: string
  decidedAt: string | null
}

const requestView = (row: typeof creditRequests.$inferSelect): RequestView => ({
  id: row.id,
  reason: row.reason,
  status: row.status,
  credits: row.credits,
  lifted: row.lifted,
  reply: row.reply,
  askedAt: row.createdAt.toISOString(),
  decidedAt: row.decidedAt?.toISOString() ?? null,
})

/** One line of a creator's list of where their credits went and came from. */
export type ActivityView = {
  id: string
  kind: "spend" | "refund" | "grant"
  /** How many of the same thing, asked for together, this line stands for: the scenes of one storyboard. */
  count: number
  /** Below zero for a spend. For several, what they come to. */
  credits: number
  /** False when it was written down without moving the balance. */
  counted: boolean
  what: Made | null
  note: string | null
  at: string
}

export type CreditsView = Standing & {
  /** Whether they may ask for more now: they have a limit, they are running low, and nothing of theirs is waiting. */
  canAsk: boolean
  /** Their request that is waiting for an answer. */
  waiting: RequestView | null
  /** The requests already answered, newest first. */
  answered: RequestView[]
  activity: ActivityView[]
}

/** How many lines of activity the Credits page shows. */
const ACTIVITY_LINES = 30

/* Events, newest first, as lines: the same thing asked for several times
   together (every scene of a storyboard, taken in one breath a
   millisecond apart) is one line with a count. */
function activityOf(events: (typeof creditEvents.$inferSelect)[]): ActivityView[] {
  const lines: ActivityView[] = []
  /** When the oldest event of the last line was. */
  let last = 0
  for (const event of events) {
    const at = event.createdAt.getTime()
    const what = event.what && isMade(event.what) ? event.what : null
    const before = lines.at(-1)
    if (
      before &&
      event.kind !== "grant" &&
      before.kind === event.kind &&
      before.what === what &&
      before.counted === event.counted &&
      last - at < 1_000
    ) {
      before.count += 1
      before.credits += event.credits
    } else {
      lines.push({
        id: event.id,
        kind: event.kind as ActivityView["kind"],
        count: 1,
        credits: event.credits,
        counted: event.counted,
        what,
        note: event.note,
        at: event.createdAt.toISOString(),
      })
    }
    last = at
  }
  return lines
}

/** Everything the creator's Credits page shows. */
export async function creditsOf(db: Db, userId: string): Promise<CreditsView> {
  const [has, requests, events] = await Promise.all([
    standingOf(db, userId),
    db.select().from(creditRequests).where(eq(creditRequests.userId, userId)).orderBy(desc(creditRequests.createdAt)).limit(10),
    db.select().from(creditEvents).where(eq(creditEvents.userId, userId)).orderBy(desc(creditEvents.createdAt)).limit(300),
  ])
  const waiting = requests.find((request) => request.status === "pending") ?? null
  return {
    ...has,
    canAsk: !has.unlimited && has.credits < LOW_CREDITS && !waiting,
    waiting: waiting && requestView(waiting),
    answered: requests.filter((request) => request.status !== "pending").map(requestView),
    activity: activityOf(events).slice(0, ACTIVITY_LINES),
  }
}

/** What the sidebar shows: the balance, and for an admin how many requests wait. */
export async function summaryOf(db: Db, user: { id: string; email: string }): Promise<CreditsSummary> {
  const admin = isAdmin(user.email)
  const [has, waiting] = await Promise.all([
    standingOf(db, user.id),
    admin ? db.$count(creditRequests, eq(creditRequests.status, "pending")) : Promise.resolve(0),
  ])
  return { ...has, admin, waiting }
}

/** Sends the creator's request to the team. One waits at a time, and only a creator who is running low may ask. */
export async function askForMore(db: Db, userId: string, reason: string, now = new Date()) {
  const why = reason.trim()
  if (!why) throw new CreditError("Say what you are making, and who you are making it for, so the team can decide.")
  if (why.length > MAX_REASON_LENGTH) {
    throw new CreditError(`Keep the reason under ${MAX_REASON_LENGTH.toLocaleString("en")} characters.`)
  }
  const has = await standingOf(db, userId)
  if (has.unlimited) throw new CreditError("You have no limit, so there is nothing to ask for.")
  if (has.credits >= LOW_CREDITS) {
    throw new CreditError(`You can ask for more once you have fewer than ${LOW_CREDITS} credits left. You have ${has.credits}.`)
  }
  const asked = await db
    .insert(creditRequests)
    .values({ userId, reason: why, createdAt: now })
    // The index that allows one waiting request for a creator.
    .onConflictDoNothing()
    .returning({ id: creditRequests.id })
  if (asked.length === 0) throw new CreditError("Your last request is still with the team. They will answer it here.")
}

/* ---------- the admin's part ---------- */

export type Admin = { id: string; email: string }

/** Refuses anyone who is not an admin, whatever page or action let them this far. */
function assertAdmin(admin: Admin) {
  if (!isAdmin(admin.email)) throw new CreditError("Only the studio's admins can do this.")
}

const tidyNote = (text: string | undefined) => text?.trim().slice(0, MAX_REPLY_LENGTH) || null

function assertGrant(credits: number, { negative = false } = {}) {
  const least = negative ? -MAX_GRANT : 1
  if (!Number.isInteger(credits) || credits === 0 || credits < least || credits > MAX_GRANT) {
    throw new CreditError(
      negative
        ? `Give a whole number of credits, up to ${MAX_GRANT.toLocaleString("en")}. A number below zero takes credits away.`
        : `Give a whole number of credits, from 1 to ${MAX_GRANT.toLocaleString("en")}.`,
    )
  }
}

export type Decision =
  /** Add this many credits. */
  | { approve: true; credits: number; reply?: string }
  /** Lift the creator's limit. */
  | { approve: true; unlimited: true; reply?: string }
  | { approve: false; reply?: string }

/** Answers a waiting request: with credits, with no limit, or with a no. The reply is for the creator to read. */
export async function decide(db: Db, admin: Admin, requestId: string, decision: Decision, now = new Date()) {
  assertAdmin(admin)
  const lifted = decision.approve && "unlimited" in decision
  const credits = decision.approve && "credits" in decision ? decision.credits : null
  if (credits !== null) assertGrant(credits)
  await db.transaction(async (tx) => {
    const [request] = await tx
      .update(creditRequests)
      .set({
        status: decision.approve ? "approved" : "declined",
        credits,
        lifted,
        reply: tidyNote(decision.reply),
        decidedBy: admin.id,
        decidedAt: now,
      })
      .where(and(eq(creditRequests.id, requestId), eq(creditRequests.status, "pending")))
      .returning({ userId: creditRequests.userId })
    if (!request) throw new CreditError("That request has been answered already. Reload the page.")
    if (lifted) await tx.update(users).set({ creditsUnlimited: true }).where(eq(users.id, request.userId))
    if (credits !== null) await give(tx, request.userId, credits, { byUserId: admin.id, requestId, note: tidyNote(decision.reply) }, now)
  })
}

async function give(
  tx: Executor,
  userId: string,
  credits: number,
  from: { byUserId: string; requestId?: string; note: string | null },
  now: Date,
) {
  const [row] = await tx
    .update(users)
    // Taking away stops at nothing left.
    .set({ credits: sql`greatest(${users.credits} + ${credits}, 0)` })
    .where(eq(users.id, userId))
    .returning({ id: users.id })
  if (!row) throw new CreditError("That creator is not here any more.")
  await tx.insert(creditEvents).values({ userId, kind: "grant", credits, ...from, createdAt: now })
}

/** Adds credits to a creator without being asked, or with a number below zero takes some away. */
export async function grant(db: Db, admin: Admin, userId: string, credits: number, note?: string, now = new Date()) {
  assertAdmin(admin)
  assertGrant(credits, { negative: true })
  await db.transaction((tx) => give(tx, userId, credits, { byUserId: admin.id, note: tidyNote(note) }, now))
}

/** Lifts a creator's limit, or puts it back. Their balance stays as it was underneath. */
export async function setUnlimited(db: Db, admin: Admin, userId: string, unlimited: boolean) {
  assertAdmin(admin)
  const changed = await db.update(users).set({ creditsUnlimited: unlimited }).where(eq(users.id, userId)).returning({ id: users.id })
  if (changed.length === 0) throw new CreditError("That creator is not here any more.")
}

/** What a creator has had made, counted by kind, with failed work taken out. */
export type Used = { what: Made; count: number; credits: number }

export type CreatorView = Standing & {
  id: string
  name: string | null
  email: string
  /** True for an admin, whose missing limit comes from ADMIN_EMAILS and cannot be changed here. */
  admin: boolean
  /** Whether an admin lifted their limit, as opposed to their being one. */
  lifted: boolean
  joinedAt: string
  used: Used[]
  /** What everything they had made comes to, in credits. */
  usedCredits: number
}

export type WaitingRequest = RequestView & { creator: CreatorView }

export type AdminView = { waiting: WaitingRequest[]; creators: CreatorView[] }

/** Everything the admin's page shows: the requests waiting, oldest first, and every creator. */
export async function adminView(db: Db, admin: Admin): Promise<AdminView> {
  assertAdmin(admin)
  const [recent, usage, waiting] = await Promise.all([
    db.select().from(users).orderBy(desc(users.createdAt)).limit(500),
    db
      .select({
        userId: creditEvents.userId,
        what: creditEvents.what,
        // A refund takes its spend back out of the count.
        count: sql<number>`sum(case when ${creditEvents.kind} = 'spend' then 1 else -1 end)::int`,
        credits: sql<number>`(-sum(${creditEvents.credits}))::int`,
      })
      .from(creditEvents)
      .where(inArray(creditEvents.kind, ["spend", "refund"]))
      .groupBy(creditEvents.userId, creditEvents.what),
    db.select().from(creditRequests).where(eq(creditRequests.status, "pending")).orderBy(creditRequests.createdAt),
  ])
  // Whoever is waiting is shown, however long ago they joined.
  const recentIds = new Set(recent.map((person) => person.id))
  const missing = waiting.map((request) => request.userId).filter((id) => !recentIds.has(id))
  const people = missing.length > 0 ? [...recent, ...(await db.select().from(users).where(inArray(users.id, missing)))] : recent
  const usedBy = new Map<string, Used[]>()
  for (const row of usage) {
    if (!row.what || !isMade(row.what) || row.count <= 0) continue
    usedBy.set(row.userId, [...(usedBy.get(row.userId) ?? []), { what: row.what, count: row.count, credits: row.credits }])
  }
  const creators = people.map((person): CreatorView => {
    const used = (usedBy.get(person.id) ?? []).sort((a, b) => b.credits - a.credits)
    return {
      ...standing(person),
      id: person.id,
      name: person.name,
      email: person.email,
      admin: isAdmin(person.email),
      lifted: person.creditsUnlimited,
      joinedAt: person.createdAt.toISOString(),
      used,
      usedCredits: used.reduce((sum, row) => sum + row.credits, 0),
    }
  })
  const byId = new Map(creators.map((creator) => [creator.id, creator]))
  return {
    waiting: waiting.flatMap((request) => {
      const creator = byId.get(request.userId)
      return creator ? [{ ...requestView(request), creator }] : []
    }),
    creators,
  }
}
