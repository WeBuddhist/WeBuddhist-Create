import { and, eq, inArray } from "drizzle-orm"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { mediaAssets, postTargetEvents, postTargets, socialAccounts, users } from "@/lib/db/schema"
import {
  createDraft,
  disconnectAccount,
  getPost,
  listPosts,
  listPostsBetween,
  listPostsPage,
  markTargetPublished,
  publishNow,
  reschedulePost,
  saveDraft,
  schedulePost,
  scheduleSummary,
  unschedulePost,
  type DraftInput,
} from "@/lib/posts"
import { runDueWork } from "@/lib/publish/worker"
import { listAccounts } from "@/lib/social-accounts"
import { findOrCreateUser } from "@/lib/users"
import { ensureSandboxAccounts, sandboxRules } from "@/tests/sandbox-network"

let userId: string
let accountIds: string[]
const now = new Date("2026-12-07T10:00:00Z")
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
const draft = (over: Partial<DraftInput> = {}): DraftInput => ({
  body: "Hello",
  accountIds,
  media: [],
  overrides: {},
  options: {},
  ...over,
})
const when = (minutes: number) => ({ at: later(minutes), timezone: "Asia/Kolkata" })

beforeEach(async () => {
  await db().delete(users)
  userId = (await findOrCreateUser(db(), { uid: "google-oauth2|1", email: "tenzin@example.com", name: "Tenzin", picture: null })).id
  await ensureSandboxAccounts(db(), userId)
  accountIds = (await listAccounts(db(), userId)).map((account) => account.id)
})
afterAll(async () => {
  await db().$client.end()
})

describe("scheduling", () => {
  it("is summed up for the studio's home: how many, and the first to go out", async () => {
    expect(await scheduleSummary(db(), userId)).toEqual({ count: 0, next: null })
    const second = await createDraft(db(), userId)
    await schedulePost(db(), userId, second, draft(), when(60), now)
    const sooner = await createDraft(db(), userId)
    await schedulePost(db(), userId, sooner, draft(), when(30), now)
    await createDraft(db(), userId)
    expect(await scheduleSummary(db(), userId)).toEqual({
      count: 2,
      next: { id: sooner, scheduledAt: when(30).at.toISOString(), timezone: "Asia/Kolkata" },
    })
    // The home's desk asks for a few of each kind; the soonest first.
    expect((await listPosts(db(), userId, "scheduled", 1)).map((post) => post.id)).toEqual([sooner])
  })

  it("holds a post until its time, then the worker sends it", async () => {
    const postId = await createDraft(db(), userId)
    await schedulePost(db(), userId, postId, draft(), when(30), now)
    expect(await getPost(db(), userId, postId)).toMatchObject({
      status: "scheduled",
      scheduledAt: later(30).toISOString(),
      timezone: "Asia/Kolkata",
      targets: [{ status: "pending" }, { status: "pending" }],
    })
    expect(await runDueWork(db(), () => later(29))).toMatchObject({ released: 0, ran: 0 })
    expect(await runDueWork(db(), () => later(30))).toMatchObject({ released: 1, ran: 2 })
    expect((await getPost(db(), userId, postId))?.status).toBe("published")
  })

  it("refuses a time that has passed, one too far off, and a post that could never go out", async () => {
    const postId = await createDraft(db(), userId)
    await expect(schedulePost(db(), userId, postId, draft(), when(-1), now)).rejects.toThrow(/already passed/)
    await expect(schedulePost(db(), userId, postId, draft(), when(60 * 24 * 400), now)).rejects.toThrow(/up to a year/)
    await expect(schedulePost(db(), userId, postId, draft({ body: "x".repeat(281) }), when(30), now)).rejects.toThrow(/280 characters/)
    await expect(schedulePost(db(), userId, postId, draft({ accountIds: [] }), when(30), now)).rejects.toThrow(/at least one account/)
    expect((await getPost(db(), userId, postId))?.status).toBe("draft")
  })

  it("can be moved, and taken off the schedule to edit", async () => {
    const postId = await createDraft(db(), userId)
    await schedulePost(db(), userId, postId, draft(), when(30), now)
    await reschedulePost(db(), userId, postId, when(90), now)
    expect(await runDueWork(db(), () => later(60))).toMatchObject({ released: 0 })

    await unschedulePost(db(), userId, postId, now)
    expect(await getPost(db(), userId, postId)).toMatchObject({ status: "draft", scheduledAt: null })
    expect(await runDueWork(db(), () => later(120))).toMatchObject({ released: 0, ran: 0 })
    await saveDraft(db(), userId, postId, draft({ body: "Edited" }))
    expect((await getPost(db(), userId, postId))?.body).toBe("Edited")
  })

  it("cannot be moved, cancelled or edited once it has started, or by anyone else", async () => {
    const postId = await createDraft(db(), userId)
    await schedulePost(db(), userId, postId, draft(), when(30), now)
    const other = await findOrCreateUser(db(), { uid: "google-oauth2|2", email: "pema@example.com", name: null, picture: null })
    await expect(reschedulePost(db(), other.id, postId, when(90), now)).rejects.toThrow(/no longer scheduled/)
    await expect(unschedulePost(db(), other.id, postId, now)).rejects.toThrow(/no longer scheduled/)
    await expect(saveDraft(db(), userId, postId, draft())).rejects.toThrow(/no longer be edited/)

    await runDueWork(db(), () => later(30))
    await expect(reschedulePost(db(), userId, postId, when(90), now)).rejects.toThrow(/no longer scheduled/)
    await expect(unschedulePost(db(), userId, postId, now)).rejects.toThrow(/no longer scheduled/)
  })

  it("shows up in the list's tabs and in the calendar's span", async () => {
    const scheduled = await createDraft(db(), userId)
    await schedulePost(db(), userId, scheduled, draft(), when(30), now)
    const sent = await createDraft(db(), userId)
    await publishNow(db(), userId, sent, draft(), now)
    await runDueWork(db(), () => now)
    await createDraft(db(), userId)

    const ids = async (filter: Parameters<typeof listPosts>[2]) => (await listPosts(db(), userId, filter)).map((post) => post.id)
    expect(await ids("scheduled")).toEqual([scheduled])
    expect(await ids("published")).toEqual([sent])
    expect(await ids("drafts")).toHaveLength(1)
    expect(await ids("failed")).toEqual([])
    expect(await ids("all")).toHaveLength(3)

    const paged = await listPostsPage(db(), userId, "all", 2, 2)
    expect(paged).toMatchObject({ page: 2, pageCount: 2, total: 3 })
    expect(paged.posts).toHaveLength(1)
    const first = await listPostsPage(db(), userId, "all", 1, 2)
    expect([...first.posts, ...paged.posts].map((post) => post.id).sort()).toEqual((await ids("all")).sort())
    // Past the end is the last page; nothing at all is one empty page.
    expect(await listPostsPage(db(), userId, "all", 9, 2)).toMatchObject({ page: 2 })
    expect(await listPostsPage(db(), userId, "failed", 3, 2)).toMatchObject({ posts: [], page: 1, pageCount: 1, total: 0 })

    const day = await listPostsBetween(db(), userId, later(-60), later(60))
    expect(day.map((post) => post.id).sort()).toEqual([scheduled, sent].sort())
    expect(await listPostsBetween(db(), userId, later(60), later(120))).toEqual([])
  })
})

describe("a caption for one network", () => {
  it("is what that network is sent and what it is checked against", async () => {
    const postId = await createDraft(db(), userId)
    await publishNow(db(), userId, postId, draft({ overrides: { sandbox: "Hello [fail]" } }), now)
    const stored = await db().select({ override: postTargets.bodyOverride }).from(postTargets).where(eq(postTargets.postId, postId))
    expect(stored.map((target) => target.override)).toEqual(["Hello [fail]", "Hello [fail]"])
    await runDueWork(db(), () => now)
    expect((await getPost(db(), userId, postId))?.status).toBe("failed")

    const tooLong = await createDraft(db(), userId)
    await expect(publishNow(db(), userId, tooLong, draft({ overrides: { sandbox: "x".repeat(281) } }), now)).rejects.toThrow(
      /280 characters/,
    )
    // An empty caption is no caption: the post's own text is used.
    await publishNow(db(), userId, tooLong, draft({ overrides: { sandbox: "   " } }), now)
    expect((await getPost(db(), userId, tooLong))?.targets[0].bodyOverride).toBeNull()
  })
})

describe("media and settings on a post", () => {
  async function asset(kind: "image" | "video", mime: string, owner = userId) {
    const [row] = await db()
      .insert(mediaAssets)
      .values({
        userId: owner,
        kind,
        status: "ready",
        storageKey: `test/${crypto.randomUUID()}`,
        mime,
        bytes: 1000,
        originalFilename: "f",
        width: 100,
        height: 100,
      })
      .returning({ id: mediaAssets.id })
    return row.id
  }
  async function youtube() {
    const [row] = await db()
      .insert(socialAccounts)
      .values({ userId, network: "youtube", externalId: "UC1", displayName: "Dharma Talks" })
      .returning({ id: socialAccounts.id })
    return row.id
  }

  it("keeps files in the creator's order, with their descriptions", async () => {
    const [a, b] = [await asset("image", "image/png"), await asset("image", "image/jpeg")]
    const postId = await createDraft(db(), userId)
    await saveDraft(
      db(),
      userId,
      postId,
      draft({
        media: [
          { id: b, altText: "Second first" },
          { id: a, altText: null },
        ],
      }),
    )
    expect((await getPost(db(), userId, postId))?.media).toMatchObject([
      { id: b, altText: "Second first", url: null },
      { id: a, altText: null },
    ])
  })

  it("refuses a file that is someone else's or not finished uploading", async () => {
    const other = await findOrCreateUser(db(), { uid: "google-oauth2|2", email: "pema@example.com", name: null, picture: null })
    const theirs = await asset("image", "image/png", other.id)
    const postId = await createDraft(db(), userId)
    await expect(saveDraft(db(), userId, postId, draft({ media: [{ id: theirs, altText: null }] }))).rejects.toThrow(/no longer there/)
  })

  it("checks each network against its own rules: YouTube wants a video and a title", async () => {
    const channel = await youtube()
    const [image, video] = [await asset("image", "image/png"), await asset("video", "video/mp4")]
    const to = (over: Partial<DraftInput>) => draft({ accountIds: [channel], ...over })
    const postId = await createDraft(db(), userId)
    await expect(publishNow(db(), userId, postId, to({}), now)).rejects.toThrow(/only takes posts with a video/)
    await expect(publishNow(db(), userId, postId, to({ media: [{ id: image, altText: null }] }), now)).rejects.toThrow(
      /does not take images/,
    )
    await expect(publishNow(db(), userId, postId, to({ media: [{ id: video, altText: null }] }), now)).rejects.toThrow(/needs a title/)

    await publishNow(
      db(),
      userId,
      postId,
      to({ media: [{ id: video, altText: null }], options: { youtube: { title: "A talk", privacy: "unlisted" } } }),
      now,
    )
    expect((await getPost(db(), userId, postId))?.targets[0]).toMatchObject({
      network: "youtube",
      options: { title: "A talk", privacy: "unlisted" },
    })
  })
})

describe("settling a post whose outcome nobody knows", () => {
  it("lets the creator say it did go out", async () => {
    const postId = await createDraft(db(), userId)
    await publishNow(db(), userId, postId, draft({ body: "Outcome [unknown]", accountIds: [accountIds[0]] }), now)
    await runDueWork(db(), () => now)
    const [target] = (await getPost(db(), userId, postId))!.targets
    expect(target.status).toBe("uncertain")

    const other = await findOrCreateUser(db(), { uid: "google-oauth2|2", email: "pema@example.com", name: null, picture: null })
    await expect(markTargetPublished(db(), other.id, target.id, now)).rejects.toThrow(/not waiting/)
    await markTargetPublished(db(), userId, target.id, now)
    expect(await getPost(db(), userId, postId)).toMatchObject({
      status: "published",
      targets: [{ status: "published", errorMessage: null }],
    })
    await expect(markTargetPublished(db(), userId, target.id, now)).rejects.toThrow(/not waiting/)
  })
})

describe("disconnecting an account on a network that has the studio forget what it was told", () => {
  // YouTube is the one such network; the pretend one stands in for it here.
  beforeEach(() => {
    sandboxRules.forgetsOnDisconnect = true
  })
  afterEach(() => {
    delete sandboxRules.forgetsOnDisconnect
  })

  it("keeps what was sent, shown as disconnected, and takes the account off what was not, deleting a post left going nowhere", async () => {
    const [gone, kept] = accountIds
    const make = async (how: "publish" | "schedule" | "draft", accounts: string[]) => {
      const postId = await createDraft(db(), userId)
      if (how === "publish") await publishNow(db(), userId, postId, draft({ accountIds: accounts }), now)
      if (how === "schedule") await schedulePost(db(), userId, postId, draft({ accountIds: accounts }), when(30), now)
      if (how === "draft") await saveDraft(db(), userId, postId, draft({ accountIds: accounts }))
      return postId
    }
    const published = await make("publish", [gone])
    const scheduled = await make("schedule", [gone])
    const unsent = await make("draft", [gone])
    const publishedToBoth = await make("publish", [gone, kept])
    const scheduledToBoth = await make("schedule", [gone, kept])
    const unsentToBoth = await make("draft", [gone, kept])
    const elsewhere = await make("schedule", [kept])
    await runDueWork(db(), () => now)
    expect((await db().select().from(postTargets).where(eq(postTargets.postId, published)))[0].externalPostId).toMatch(/^sandbox-/)

    await disconnectAccount(db(), userId, gone)
    // Sent: kept, and the account shows as disconnected.
    const there = { accountName: "Disconnected Sandbox account", accountHandle: null, accountConnected: false, externalUrl: null }
    const stays = { accountName: "Sandbox Two", accountConnected: true }
    expect(await getPost(db(), userId, published)).toMatchObject({
      status: "published",
      body: "Hello",
      targets: [{ ...there, status: "published" }],
    })
    expect(await getPost(db(), userId, publishedToBoth)).toMatchObject({
      status: "published",
      targets: [
        { ...there, status: "published" },
        { ...stays, status: "published" },
      ],
    })
    // Not sent, and going only there: deleted.
    expect(await getPost(db(), userId, scheduled)).toBeNull()
    expect(await getPost(db(), userId, unsent)).toBeNull()
    // Not sent, and also going elsewhere: kept, without the account.
    expect((await getPost(db(), userId, scheduledToBoth))?.targets).toMatchObject([{ ...stays, status: "pending" }])
    expect((await getPost(db(), userId, unsentToBoth))?.targets).toMatchObject([{ ...stays, status: "pending" }])
    expect(await getPost(db(), userId, scheduledToBoth)).toMatchObject({ status: "scheduled", body: "Hello" })
    expect(await getPost(db(), userId, unsentToBoth)).toMatchObject({ status: "draft", body: "Hello" })
    expect((await getPost(db(), userId, elsewhere))?.targets).toHaveLength(1)

    // Nothing the network said about the account or its posts is left.
    const [account] = await db().select().from(socialAccounts).where(eq(socialAccounts.id, gone))
    expect(account).toMatchObject({ status: "disconnected", handle: null, avatarUrl: null, profileUrl: null, meta: {} })
    expect(account.externalId).not.toMatch(/^sandbox-/)
    const sent = await db().select().from(postTargets).where(eq(postTargets.socialAccountId, gone))
    expect(sent.map((target) => target.postId).sort()).toEqual([published, publishedToBoth].sort())
    for (const target of sent) expect(target).toMatchObject({ externalPostId: null, externalUrl: null, remoteHandle: null })
    const history = await db()
      .select()
      .from(postTargetEvents)
      .where(
        inArray(
          postTargetEvents.postTargetId,
          sent.map((target) => target.id),
        ),
      )
    expect(history.length).toBeGreaterThan(0)
    expect(JSON.stringify(history)).not.toMatch(/externalPostId/)
    // The other account's link to the same post is untouched.
    const [other] = await db()
      .select()
      .from(postTargets)
      .where(and(eq(postTargets.postId, publishedToBoth), eq(postTargets.socialAccountId, kept)))
    expect(other.externalPostId).toMatch(/^sandbox-/)

    expect((await listAccounts(db(), userId)).map((account) => account.id)).toEqual([kept])
    // The posts still scheduled go out to the account that is left.
    expect(await runDueWork(db(), () => later(30))).toMatchObject({ released: 2, ran: 2 })
    expect((await getPost(db(), userId, scheduledToBoth))?.status).toBe("published")
  })

  it("touches nothing of another creator's", async () => {
    const postId = await createDraft(db(), userId)
    await publishNow(db(), userId, postId, draft({ accountIds: [accountIds[0]] }), now)
    await runDueWork(db(), () => now)
    const other = await findOrCreateUser(db(), { uid: "google-oauth2|2", email: "pema@example.com", name: null, picture: null })
    await disconnectAccount(db(), other.id, accountIds[0])
    expect((await getPost(db(), userId, postId))?.targets).toMatchObject([{ accountName: "Sandbox One", accountConnected: true }])
    expect(await listAccounts(db(), userId)).toHaveLength(2)
  })
})

describe("disconnecting an account on any other network", () => {
  it("forgets the sign-in and leaves every post as it was", async () => {
    const [gone] = accountIds
    const published = await createDraft(db(), userId)
    await publishNow(db(), userId, published, draft({ accountIds: [gone] }), now)
    await runDueWork(db(), () => now)
    const scheduled = await createDraft(db(), userId)
    await schedulePost(db(), userId, scheduled, draft({ accountIds: [gone] }), when(30), now)
    const before = [await getPost(db(), userId, published), await getPost(db(), userId, scheduled)]

    await disconnectAccount(db(), userId, gone)
    const gray = (post: Awaited<ReturnType<typeof getPost>>) => ({
      ...post,
      targets: post?.targets.map((target) => ({ ...target, accountConnected: false })),
    })
    expect([await getPost(db(), userId, published), await getPost(db(), userId, scheduled)]).toEqual(before.map(gray))
    expect(before[0]).toMatchObject({ status: "published", targets: [{ accountName: "Sandbox One" }] })
    expect((await listAccounts(db(), userId)).map((account) => account.id)).toEqual([accountIds[1]])
    expect(await db().select({ status: socialAccounts.status }).from(socialAccounts).where(eq(socialAccounts.id, gone))).toEqual([
      { status: "disconnected" },
    ])
  })
})
