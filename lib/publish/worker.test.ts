import { and, asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { posts, postTargetEvents, postTargets, socialAccounts, users } from "@/lib/db/schema"
import { createDraft, getPost, publishNow, retryTarget } from "@/lib/posts"
import { runDueWork } from "@/lib/publish/worker"
import { listAccounts } from "@/lib/social-accounts"
import { findOrCreateUser } from "@/lib/users"
import { ensureSandboxAccounts } from "@/tests/sandbox-network"

/* The worker against a real database and the tests' pretend network
   (tests/sandbox-network.ts). Time is a value the test moves, so a retry
   due in three seconds is run by stepping the clock, not by waiting. */

let userId: string
let accountIds: string[]
let clock: Date
const now = () => clock
const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms)
}

beforeEach(async () => {
  await db().delete(users)
  const user = await findOrCreateUser(db(), { uid: "google-oauth2|1", email: "tenzin@example.com", name: "Tenzin", picture: null })
  userId = user.id
  await ensureSandboxAccounts(db(), userId)
  accountIds = (await listAccounts(db(), userId)).map((account) => account.id)
  clock = new Date()
})

afterAll(async () => {
  await db().$client.end()
})

const draft = (body: string, ids: string[]) => ({ body, accountIds: ids, media: [], overrides: {}, options: {} })

async function publish(body: string, to = accountIds) {
  const postId = await createDraft(db(), userId)
  await publishNow(db(), userId, postId, draft(body, to), clock)
  return postId
}

async function view(postId: string) {
  const post = await getPost(db(), userId, postId)
  if (!post) throw new Error("post not found")
  return { status: post.status, targets: post.targets.map((target) => target.status), post }
}

describe("publish now", () => {
  it("queues a target per account and sends nothing by itself", async () => {
    const postId = await publish("Hello")
    expect(await view(postId)).toMatchObject({ status: "publishing", targets: ["queued", "queued"] })
  })

  it("refuses an empty post, too long a post, and no accounts", async () => {
    const postId = await createDraft(db(), userId)
    await expect(publishNow(db(), userId, postId, draft("  ", accountIds))).rejects.toThrow(/needs some text/)
    await expect(publishNow(db(), userId, postId, draft("x".repeat(281), accountIds))).rejects.toThrow(/280 characters/)
    await expect(publishNow(db(), userId, postId, draft("Hello", []))).rejects.toThrow(/at least one account/)
    expect((await view(postId)).status).toBe("draft")
  })

  it("refuses another creator's account and another creator's post", async () => {
    const other = await findOrCreateUser(db(), { uid: "google-oauth2|2", email: "pema@example.com", name: null, picture: null })
    await ensureSandboxAccounts(db(), other.id)
    const theirs = (await listAccounts(db(), other.id)).map((account) => account.id)
    const postId = await createDraft(db(), userId)
    await expect(publishNow(db(), userId, postId, draft("Hello", theirs))).rejects.toThrow(/at least one account/)
    await expect(publishNow(db(), other.id, postId, draft("Hello", theirs))).rejects.toThrow(/no longer exists/)
  })

  it("cannot be sent twice", async () => {
    const postId = await publish("Hello")
    await expect(publishNow(db(), userId, postId, draft("Hello", accountIds))).rejects.toThrow(/already been sent/)
  })
})

describe("the worker", () => {
  it("publishes a queued post to every account", async () => {
    const postId = await publish("Hello")
    expect(await runDueWork(db(), now)).toMatchObject({ ran: 2 })
    const { status, targets, post } = await view(postId)
    expect(status).toBe("published")
    expect(targets).toEqual(["published", "published"])
    expect(post.publishedAt).not.toBeNull()
  })

  it("marks a rejected post failed, with the network's reason", async () => {
    const postId = await publish("This will [fail]")
    await runDueWork(db(), now)
    const { status, targets, post } = await view(postId)
    expect(status).toBe("failed")
    expect(targets).toEqual(["failed", "failed"])
    expect(post.targets[0].errorMessage).toMatch(/rejected/)
  })

  it("marks a post partial when one account takes it and one does not", async () => {
    const postId = await publish("Only [partial]")
    await runDueWork(db(), now)
    expect(await view(postId)).toMatchObject({ status: "partial", targets: ["published", "failed"] })
  })

  it("waits and tries again after a temporary error", async () => {
    const postId = await publish("Please [retry]", [accountIds[0]])
    await runDueWork(db(), now)
    expect(await view(postId)).toMatchObject({ status: "publishing", targets: ["queued"] })

    // Not due yet: nothing runs.
    expect(await runDueWork(db(), now)).toMatchObject({ ran: 0 })

    advance(3_000)
    await runDueWork(db(), now)
    expect((await view(postId)).targets).toEqual(["queued"])

    advance(3_000)
    await runDueWork(db(), now)
    const { status, post } = await view(postId)
    expect(status).toBe("published")
    expect(post.targets[0].attemptCount).toBe(3)
  })

  it("asks again while the network is processing, without using up attempts", async () => {
    const postId = await publish("Still [processing]", [accountIds[0]])
    await runDueWork(db(), now)
    expect(await view(postId)).toMatchObject({ status: "publishing", targets: ["processing"] })
    advance(3_000)
    await runDueWork(db(), now)
    expect((await view(postId)).targets).toEqual(["processing"])
    advance(3_000)
    await runDueWork(db(), now)
    const { status, post } = await view(postId)
    expect(status).toBe("published")
    expect(post.targets[0].attemptCount).toBe(1)
  })

  it("does not guess when an attempt breaks off: the target is uncertain and is never retried by itself", async () => {
    const postId = await publish("Outcome [unknown]", [accountIds[0]])
    await runDueWork(db(), now)
    expect(await view(postId)).toMatchObject({ status: "failed", targets: ["uncertain"] })
    advance(60 * 60_000)
    expect(await runDueWork(db(), now)).toMatchObject({ ran: 0 })
  })

  it("keeps what the network itself reported in the history, and out of what the creator reads", async () => {
    const postId = await publish("Meta is down [outage]", [accountIds[0]])
    await runDueWork(db(), now)
    const [target] = (await view(postId)).post.targets
    expect(target.status).toBe("uncertain")
    expect(target.errorMessage).not.toMatch(/sandbox-trace/)
    const [event] = await db()
      .select({ detail: postTargetEvents.detail })
      .from(postTargetEvents)
      .where(and(eq(postTargetEvents.postTargetId, target.id), eq(postTargetEvents.toStatus, "uncertain")))
    expect(event.detail).toMatchObject({ code: "unknown_outcome", network: { status: 500, code: 2, trace: "sandbox-trace" } })
  })

  it("runs each target once when two workers pass at the same moment", async () => {
    const postId = await publish("Hello")
    await Promise.all([runDueWork(db(), now), runDueWork(db(), now), runDueWork(db(), now)])
    expect((await view(postId)).status).toBe("published")
    const claims = await db().select().from(postTargetEvents).where(eq(postTargetEvents.toStatus, "publishing"))
    expect(claims).toHaveLength(2)
  })

  it("starts a scheduled post when its time has come, and not before", async () => {
    const postId = await createDraft(db(), userId)
    const due = new Date(clock.getTime() + 60_000)
    await db().update(posts).set({ body: "Later", status: "scheduled", scheduledAt: due }).where(eq(posts.id, postId))
    const accounts = await db().select().from(socialAccounts).where(eq(socialAccounts.userId, userId))
    await db()
      .insert(postTargets)
      .values(accounts.map((a) => ({ postId, socialAccountId: a.id, network: a.network })))

    expect(await runDueWork(db(), now)).toMatchObject({ released: 0, ran: 0 })
    expect((await view(postId)).status).toBe("scheduled")

    advance(60_000)
    expect(await runDueWork(db(), now)).toMatchObject({ released: 1, ran: 2 })
    expect((await view(postId)).status).toBe("published")
  })
})

describe("a worker that vanished", () => {
  async function abandon(postId: string, remoteHandle: unknown) {
    await db()
      .update(postTargets)
      .set({
        status: "publishing",
        runAt: null,
        lockedUntil: new Date(clock.getTime() - 1_000),
        remoteHandle,
        attemptCount: 1,
        lastAttemptAt: clock,
      })
      .where(eq(postTargets.postId, postId))
  }

  it("leaves the target uncertain when the network had not answered", async () => {
    const postId = await publish("Hello", [accountIds[0]])
    await abandon(postId, null)
    expect(await runDueWork(db(), now)).toMatchObject({ recovered: 1, ran: 0 })
    const { status, targets, post } = await view(postId)
    expect(status).toBe("failed")
    expect(targets).toEqual(["uncertain"])
    expect(post.targets[0].errorMessage).toMatch(/interrupted/)
  })

  it("picks up where it left off when the network had already taken the post", async () => {
    const postId = await publish("Hello", [accountIds[0]])
    await abandon(postId, { checks: 1 })
    expect(await runDueWork(db(), now)).toMatchObject({ recovered: 1, ran: 1 })
    expect((await view(postId)).status).toBe("published")
  })

  it("does not take a target whose lease is still running", async () => {
    const postId = await publish("Hello", [accountIds[0]])
    await db()
      .update(postTargets)
      .set({ status: "publishing", runAt: null, lockedUntil: new Date(clock.getTime() + 60_000) })
      .where(eq(postTargets.postId, postId))
    expect(await runDueWork(db(), now)).toMatchObject({ recovered: 0, ran: 0 })
  })
})

describe("retrying", () => {
  it("sends a failed target again and the post follows", async () => {
    const postId = await publish("Only [partial]")
    await runDueWork(db(), now)
    const failed = (await view(postId)).post.targets.find((target) => target.status === "failed")!
    // The creator fixes the text's cause elsewhere; here the marker is simply removed.
    await db().update(posts).set({ body: "Fixed" }).where(eq(posts.id, postId))
    await retryTarget(db(), userId, failed.id, clock)
    expect(await view(postId)).toMatchObject({ status: "publishing", targets: ["published", "queued"] })
    await runDueWork(db(), now)
    expect(await view(postId)).toMatchObject({ status: "published", targets: ["published", "published"] })
  })

  it("refuses a target that is not waiting for it, and anyone else's", async () => {
    const postId = await publish("Hello")
    await runDueWork(db(), now)
    const done = (await view(postId)).post.targets[0]
    await expect(retryTarget(db(), userId, done.id)).rejects.toThrow(/not waiting/)
    const other = await findOrCreateUser(db(), { uid: "google-oauth2|2", email: "pema@example.com", name: null, picture: null })
    await expect(retryTarget(db(), other.id, done.id)).rejects.toThrow(/not waiting/)
  })

  it("keeps a history of every step", async () => {
    const postId = await publish("Please [retry]", [accountIds[0]])
    for (let i = 0; i < 3; i++) {
      await runDueWork(db(), now)
      advance(3_000)
    }
    const [target] = (await view(postId)).post.targets
    const history = await db()
      .select({ from: postTargetEvents.fromStatus, to: postTargetEvents.toStatus })
      .from(postTargetEvents)
      .where(eq(postTargetEvents.postTargetId, target.id))
      .orderBy(asc(postTargetEvents.createdAt), asc(postTargetEvents.id))
    expect(history.map((event) => event.to)).toEqual(expect.arrayContaining(["queued", "publishing", "published"]))
    expect(history.filter((event) => event.to === "publishing")).toHaveLength(3)
  })
})
