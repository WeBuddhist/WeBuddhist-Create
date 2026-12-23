import { eq } from "drizzle-orm"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  adminView,
  askForMore,
  assertCanAfford,
  charge,
  CreditError,
  creditsOf,
  decide,
  grant,
  isAdmin,
  OutOfCredits,
  refund,
  setUnlimited,
  standingOf,
  summaryOf,
} from "@/lib/credits"
import { LOW_CREDITS, MAX_GRANT, PRICES, STARTING_CREDITS, transcriptCredits } from "@/lib/credits/rules"
import { db } from "@/lib/db"
import { creditEvents, creditRequests, users } from "@/lib/db/schema"
import { findOrCreateUser } from "@/lib/users"

/* A creator's credits: taken as work begins, returned when it fails,
   asked for with a reason and given by an admin. The things that spend
   them are stood in for by ids. */

let tenzin: string
let pema: string
const lead = { id: "", email: "lead@example.com" }
const thing = () => crypto.randomUUID()

const left = async (userId: string) => (await db().select({ credits: users.credits }).from(users).where(eq(users.id, userId)))[0].credits
const setCredits = (userId: string, credits: number) => db().update(users).set({ credits }).where(eq(users.id, userId))
const eventsOf = (userId: string) => db().select().from(creditEvents).where(eq(creditEvents.userId, userId)).orderBy(creditEvents.createdAt)

beforeEach(async () => {
  await db().delete(users)
  tenzin = (await findOrCreateUser(db(), { uid: "uid-1", email: "tenzin@example.com", name: "Tenzin", picture: null })).id
  pema = (await findOrCreateUser(db(), { uid: "uid-2", email: "pema@example.com", name: "Pema", picture: null })).id
  lead.id = (await findOrCreateUser(db(), { uid: "uid-3", email: lead.email, name: "The lead", picture: null })).id
  process.env.ADMIN_EMAILS = " Lead@Example.com , other@example.com"
})
afterEach(() => {
  delete process.env.ADMIN_EMAILS
})
afterAll(async () => {
  await db().$client.end()
})

describe("what things take", () => {
  it("prices a transcript by the three minutes begun", () => {
    expect(transcriptCredits(20_000)).toBe(1)
    expect(transcriptCredits(3 * 60_000)).toBe(1)
    expect(transcriptCredits(3 * 60_000 + 1)).toBe(2)
    expect(transcriptCredits(60 * 60_000)).toBe(20)
    expect(transcriptCredits(0)).toBe(1)
  })
})

describe("spending", () => {
  it("starts a new creator with the starting credits", async () => {
    expect(await standingOf(db(), tenzin)).toEqual({ credits: STARTING_CREDITS, unlimited: false })
  })

  it("takes what a thing costs as it begins, and writes it down", async () => {
    const frame = thing()
    await charge(db(), tenzin, [{ what: "frame", ref: frame }])
    expect(await left(tenzin)).toBe(STARTING_CREDITS - PRICES.frame)
    expect(await eventsOf(tenzin)).toEqual([
      expect.objectContaining({ kind: "spend", credits: -PRICES.frame, counted: true, what: "frame", ref: frame }),
    ])
    expect(await left(pema)).toBe(STARTING_CREDITS)
  })

  it("takes several at once or none: a creator who cannot pay for them all is told what it takes and what they have", async () => {
    await setCredits(tenzin, 10)
    const frames = [thing(), thing(), thing()]
    const asked = charge(
      db(),
      tenzin,
      frames.map((ref) => ({ what: "frame" as const, ref })),
    )
    await expect(asked).rejects.toThrow(OutOfCredits)
    await expect(asked).rejects.toThrow("This takes 12 credits and you have 10 left. Ask for more on the Credits page.")
    expect(await left(tenzin)).toBe(10)
    expect(await eventsOf(tenzin)).toEqual([])

    await charge(
      db(),
      tenzin,
      frames.slice(0, 2).map((ref) => ({ what: "frame" as const, ref })),
    )
    expect(await left(tenzin)).toBe(2)
    await setCredits(tenzin, 0)
    await expect(charge(db(), tenzin, [{ what: "search", ref: thing() }])).rejects.toThrow(/no credits left, and this takes 1/)
  })

  it("does not let two things begun at once be paid for with the same credits", async () => {
    await setCredits(tenzin, PRICES.sheet)
    const both = await Promise.allSettled([
      charge(db(), tenzin, [{ what: "sheet", ref: thing() }]),
      charge(db(), tenzin, [{ what: "sheet", ref: thing() }]),
    ])
    expect(both.map((one) => one.status).sort()).toEqual(["fulfilled", "rejected"])
    expect(await left(tenzin)).toBe(0)
  })

  it("leaves no spend behind when the work's own row could not be written", async () => {
    await expect(
      db().transaction(async (tx) => {
        await charge(tx, tenzin, [{ what: "plan", ref: thing() }])
        throw new Error("the row could not be written")
      }),
    ).rejects.toThrow("the row could not be written")
    expect(await left(tenzin)).toBe(STARTING_CREDITS)
    expect(await eventsOf(tenzin)).toEqual([])
  })

  it("shows what was asked for together as one line, and what was asked for apart as its own", async () => {
    const at = new Date("2026-12-20T08:00:00.000Z")
    const frames = [thing(), thing(), thing()]
    await charge(db(), tenzin, [{ what: "plan", ref: thing() }], at)
    await charge(
      db(),
      tenzin,
      frames.map((ref) => ({ what: "frame" as const, ref })),
      new Date(at.getTime() + 60_000),
    )
    await refund(db(), frames[1], 1, new Date(at.getTime() + 120_000))
    await charge(db(), tenzin, [{ what: "frame", ref: thing() }], new Date(at.getTime() + 180_000))

    const { activity } = await creditsOf(db(), tenzin)
    expect(activity.map(({ kind, what, count, credits }) => ({ kind, what, count, credits }))).toEqual([
      { kind: "spend", what: "frame", count: 1, credits: -PRICES.frame },
      { kind: "refund", what: "frame", count: 1, credits: PRICES.frame },
      { kind: "spend", what: "frame", count: 3, credits: -PRICES.frame * 3 },
      { kind: "spend", what: "plan", count: 1, credits: -PRICES.plan },
    ])
  })

  it("asks whether a creator could pay without taking anything", async () => {
    await setCredits(tenzin, 5)
    await expect(assertCanAfford(db(), tenzin, 5)).resolves.toBeUndefined()
    await expect(assertCanAfford(db(), tenzin, 6)).rejects.toThrow(OutOfCredits)
    expect(await left(tenzin)).toBe(5)
  })
})

describe("work that failed", () => {
  it("gives back what it took, once", async () => {
    const frame = thing()
    await charge(db(), tenzin, [{ what: "frame", ref: frame }])
    expect(await refund(db(), frame)).toBe(PRICES.frame)
    expect(await left(tenzin)).toBe(STARTING_CREDITS)
    expect(await refund(db(), frame)).toBe(0)
    expect(await left(tenzin)).toBe(STARTING_CREDITS)
    expect((await eventsOf(tenzin)).map((event) => [event.kind, event.credits])).toEqual([
      ["spend", -PRICES.frame],
      ["refund", PRICES.frame],
    ])
  })

  it("gives back the last spend on a row and leaves the ones before it, whose work did end", async () => {
    const script = thing()
    const now = new Date("2026-12-23T10:00:00Z")
    await charge(db(), tenzin, [{ what: "plan", ref: script }], now)
    await charge(db(), tenzin, [{ what: "script", ref: script }], new Date(now.getTime() + 60_000))
    expect(await refund(db(), script)).toBe(PRICES.script)
    expect(await left(tenzin)).toBe(STARTING_CREDITS - PRICES.plan)
    // Written again, and this time it ends: nothing more comes back unless it is asked for.
    await charge(db(), tenzin, [{ what: "script", ref: script }], new Date(now.getTime() + 120_000))
    expect(await left(tenzin)).toBe(STARTING_CREDITS - PRICES.plan - PRICES.script)
  })

  it("gives back as many spends as the step took, the last first", async () => {
    const video = thing()
    await charge(db(), tenzin, [
      { what: "transcript", ref: video, credits: 20 },
      { what: "clips", ref: video },
    ])
    expect(await left(tenzin)).toBe(STARTING_CREDITS - 20 - PRICES.clips)
    // The proposal failed and the transcript was kept.
    expect(await refund(db(), video)).toBe(PRICES.clips)
    expect(await left(tenzin)).toBe(STARTING_CREDITS - 20)
    // Asked again, and this time the talk itself is given up on.
    await charge(db(), tenzin, [{ what: "clips", ref: video }])
    expect(await refund(db(), video, 2)).toBe(20 + PRICES.clips)
    expect(await left(tenzin)).toBe(STARTING_CREDITS)
  })

  it("gives nothing back for a row nothing was spent on", async () => {
    expect(await refund(db(), thing())).toBe(0)
  })
})

describe("no limit", () => {
  it("knows an admin by their address, however it is written", () => {
    expect(isAdmin("lead@example.com")).toBe(true)
    expect(isAdmin("LEAD@example.com ")).toBe(true)
    expect(isAdmin("other@example.com")).toBe(true)
    expect(isAdmin("tenzin@example.com")).toBe(false)
    delete process.env.ADMIN_EMAILS
    expect(isAdmin("lead@example.com")).toBe(false)
    expect(isAdmin("")).toBe(false)
  })

  it("never refuses an admin and never takes from them, and writes down what they made all the same", async () => {
    await setCredits(lead.id, 0)
    const frame = thing()
    await charge(db(), lead.id, [{ what: "frame", ref: frame }])
    expect(await standingOf(db(), lead.id)).toEqual({ credits: 0, unlimited: true })
    expect(await eventsOf(lead.id)).toEqual([expect.objectContaining({ kind: "spend", credits: -PRICES.frame, counted: false })])
    // Nothing was taken, so nothing comes back.
    expect(await refund(db(), frame)).toBe(0)
    expect(await left(lead.id)).toBe(0)
  })

  it("is given to a creator by an admin, and taken back", async () => {
    await setCredits(tenzin, 0)
    await setUnlimited(db(), lead, tenzin, true)
    await charge(db(), tenzin, [{ what: "frame", ref: thing() }])
    expect(await standingOf(db(), tenzin)).toEqual({ credits: 0, unlimited: true })
    await setUnlimited(db(), lead, tenzin, false)
    await expect(charge(db(), tenzin, [{ what: "frame", ref: thing() }])).rejects.toThrow(OutOfCredits)
    await expect(setUnlimited(db(), { id: pema, email: "pema@example.com" }, pema, true)).rejects.toThrow(/Only the studio's admins/)
  })
})

describe("asking for more", () => {
  it("is for a creator who is running low, with a reason, one request at a time", async () => {
    await expect(askForMore(db(), tenzin, "I would like more.")).rejects.toThrow(
      `You can ask for more once you have fewer than ${LOW_CREDITS} credits left. You have ${STARTING_CREDITS}.`,
    )
    await setCredits(tenzin, LOW_CREDITS - 1)
    await expect(askForMore(db(), tenzin, "   ")).rejects.toThrow(CreditError)
    await expect(askForMore(db(), tenzin, "x".repeat(1_001))).rejects.toThrow(/under 1,000 characters/)
    expect((await creditsOf(db(), tenzin)).canAsk).toBe(true)

    await askForMore(db(), tenzin, "  Stories for the monastery school's channel.  ")
    await expect(askForMore(db(), tenzin, "And another thing.")).rejects.toThrow(/still with the team/)
    const view = await creditsOf(db(), tenzin)
    expect(view.canAsk).toBe(false)
    expect(view.waiting).toMatchObject({ reason: "Stories for the monastery school's channel.", status: "pending" })
    expect(view.answered).toEqual([])

    await setUnlimited(db(), lead, pema, true)
    await expect(askForMore(db(), pema, "More, please.")).rejects.toThrow(/no limit/)
  })

  it("is answered with credits and a reply, and only once", async () => {
    await setCredits(tenzin, 3)
    await askForMore(db(), tenzin, "Stories for the monastery school's channel.")
    const [request] = (await adminView(db(), lead)).waiting
    expect(request.creator).toMatchObject({ email: "tenzin@example.com", credits: 3, unlimited: false })

    await expect(decide(db(), { id: pema, email: "pema@example.com" }, request.id, { approve: true, credits: 200 })).rejects.toThrow(
      /Only the studio's admins/,
    )
    await expect(decide(db(), lead, request.id, { approve: true, credits: 0 })).rejects.toThrow(/from 1 to 10,000/)
    await expect(decide(db(), lead, request.id, { approve: true, credits: MAX_GRANT + 1 })).rejects.toThrow(CreditError)
    expect(await left(tenzin)).toBe(3)

    await decide(db(), lead, request.id, { approve: true, credits: 200, reply: "  Welcome aboard.  " })
    expect(await left(tenzin)).toBe(203)
    const view = await creditsOf(db(), tenzin)
    expect(view.waiting).toBeNull()
    expect(view.answered).toEqual([expect.objectContaining({ status: "approved", credits: 200, lifted: false, reply: "Welcome aboard." })])
    expect(view.activity).toEqual([expect.objectContaining({ kind: "grant", credits: 200, note: "Welcome aboard." })])
    expect((await adminView(db(), lead)).waiting).toEqual([])

    await expect(decide(db(), lead, request.id, { approve: true, credits: 200 })).rejects.toThrow(/answered already/)
    expect(await left(tenzin)).toBe(203)
  })

  it("is answered by lifting the limit, or with a no, and a creator who was refused can ask again", async () => {
    await setCredits(tenzin, 0)
    await setCredits(pema, 0)
    await askForMore(db(), tenzin, "I lead the translation team.")
    await askForMore(db(), pema, "Just trying it.")
    const waiting = (await adminView(db(), lead)).waiting
    expect(waiting.map((request) => request.creator.email)).toEqual(["tenzin@example.com", "pema@example.com"])

    await decide(db(), lead, waiting[0].id, { approve: true, unlimited: true })
    expect(await standingOf(db(), tenzin)).toEqual({ credits: 0, unlimited: true })
    expect((await creditsOf(db(), tenzin)).answered[0]).toMatchObject({ status: "approved", credits: null, lifted: true })

    await decide(db(), lead, waiting[1].id, { approve: false, reply: "Credits are for our partners for now." })
    expect(await left(pema)).toBe(0)
    const view = await creditsOf(db(), pema)
    expect(view.answered[0]).toMatchObject({ status: "declined", reply: "Credits are for our partners for now." })
    expect(view.canAsk).toBe(true)
    await expect(askForMore(db(), pema, "We have since become a partner.")).resolves.toBeUndefined()
    expect(await db().$count(creditRequests)).toBe(3)
  })
})

describe("the admin's part", () => {
  it("adds credits to anyone, and takes them away no further than nothing", async () => {
    await grant(db(), lead, tenzin, 50, "For the retreat's recordings.")
    expect(await left(tenzin)).toBe(STARTING_CREDITS + 50)
    await grant(db(), lead, tenzin, -1_000)
    expect(await left(tenzin)).toBe(0)
    await expect(grant(db(), lead, tenzin, 1.5)).rejects.toThrow(CreditError)
    await expect(grant(db(), lead, tenzin, 0)).rejects.toThrow(CreditError)
    await expect(grant(db(), lead, thing(), 10)).rejects.toThrow(/not here any more/)
    await expect(grant(db(), { id: pema, email: "pema@example.com" }, pema, 500)).rejects.toThrow(/Only the studio's admins/)
    expect((await eventsOf(tenzin)).map((event) => [event.kind, event.credits, event.byUserId, event.note])).toEqual([
      ["grant", 50, lead.id, "For the retreat's recordings."],
      ["grant", -1_000, lead.id, null],
    ])
  })

  it("shows every creator with what they have had made, failed work left out", async () => {
    const failed = thing()
    await charge(db(), tenzin, [
      { what: "frame", ref: thing() },
      { what: "frame", ref: failed },
      { what: "search", ref: thing() },
    ])
    await refund(db(), failed)
    const view = await adminView(db(), lead)
    const creator = view.creators.find((one) => one.id === tenzin)
    expect(creator).toMatchObject({
      email: "tenzin@example.com",
      credits: STARTING_CREDITS - PRICES.frame - PRICES.search,
      admin: false,
      lifted: false,
      usedCredits: PRICES.frame + PRICES.search,
      used: [
        { what: "frame", count: 1, credits: PRICES.frame },
        { what: "search", count: 1, credits: PRICES.search },
      ],
    })
    expect(view.creators.find((one) => one.id === lead.id)).toMatchObject({ admin: true, unlimited: true, lifted: false })
    await expect(adminView(db(), { id: tenzin, email: "tenzin@example.com" })).rejects.toThrow(/Only the studio's admins/)
  })

  it("tells the sidebar how many requests wait, an admin only", async () => {
    await setCredits(tenzin, 0)
    await askForMore(db(), tenzin, "Stories for the school.")
    expect(await summaryOf(db(), lead)).toEqual({ credits: STARTING_CREDITS, unlimited: true, admin: true, waiting: 1 })
    expect(await summaryOf(db(), { id: tenzin, email: "tenzin@example.com" })).toEqual({
      credits: 0,
      unlimited: false,
      admin: false,
      waiting: 0,
    })
  })
})
