import "server-only"
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, notExists, or, sql, type SQL } from "drizzle-orm"

import type { Db, Executor, Tx } from "@/lib/db"
import {
  mediaAssets,
  postMedia,
  posts,
  postTargetEvents,
  postTargets,
  socialAccounts,
  type MediaAssetRow,
  type PostStatus,
  type PostTargetStatus,
} from "@/lib/db/schema"
import { discardUnused, readyAssets, toView } from "@/lib/media"
import { MAX_MEDIA_PER_POST, postable, type MediaView } from "@/lib/media-rules"
import { getRules } from "@/lib/publish/registry"
import { logEvents, settlePost } from "@/lib/publish/worker"
import { forgetAccount, postableAccounts } from "@/lib/social-accounts"

/* A creator's posts. Every function takes the signed-in user's id and
   touches only that user's rows. The rules for moving a post from one
   status to another live here and in lib/publish/worker.ts, nowhere else:
   each move is one compare-and-set on the status it expects, so two
   clicks, or a click and the worker, cannot both win. */

export type TargetView = {
  id: string
  network: string
  accountId: string
  accountName: string
  accountHandle: string | null
  /** False once the creator has disconnected the account. */
  accountConnected: boolean
  status: PostTargetStatus
  /** This network's own text, when it differs from the post's. */
  bodyOverride: string | null
  options: Record<string, unknown>
  attemptCount: number
  errorMessage: string | null
  externalUrl: string | null
  /** ISO time the worker will next look at it, when it is waiting. */
  runAt: string | null
}

export type PostView = {
  id: string
  body: string
  status: PostStatus
  scheduledAt: string | null
  /** The zone the schedule was entered in. */
  timezone: string | null
  publishedAt: string | null
  /** ISO time of the last change to the post or any of its targets. */
  updatedAt: string
  media: MediaView[]
  targets: TargetView[]
}

/** What the composer sends. Captions and settings are per network, and
    apply to every chosen account on that network. */
export type DraftInput = {
  body: string
  accountIds: string[]
  media: { id: string; altText: string | null }[]
  overrides: Record<string, string>
  options: Record<string, Record<string, unknown>>
}

/** A refusal the creator should read, as opposed to a bug. */
export class PostError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "PostError"
  }
}

export type PostFilter = "all" | "drafts" | "scheduled" | "published" | "failed"

const filterStatuses: Record<Exclude<PostFilter, "all">, PostStatus[]> = {
  drafts: ["draft"],
  scheduled: ["scheduled"],
  published: ["publishing", "published"],
  failed: ["partial", "failed"],
}

async function loadViews(db: Db, rows: (typeof posts.$inferSelect)[]): Promise<PostView[]> {
  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)
  const [targets, media] = await Promise.all([
    db
      .select({
        target: postTargets,
        accountName: socialAccounts.displayName,
        accountHandle: socialAccounts.handle,
        accountStatus: socialAccounts.status,
      })
      .from(postTargets)
      .innerJoin(socialAccounts, eq(socialAccounts.id, postTargets.socialAccountId))
      .where(inArray(postTargets.postId, ids))
      .orderBy(socialAccounts.createdAt, socialAccounts.externalId),
    db
      .select({ postId: postMedia.postId, altText: postMedia.altText, asset: mediaAssets })
      .from(postMedia)
      .innerJoin(mediaAssets, eq(mediaAssets.id, postMedia.mediaAssetId))
      .where(inArray(postMedia.postId, ids))
      .orderBy(postMedia.position),
  ])
  return Promise.all(
    rows.map(async (row) => {
      const own = targets.filter(({ target }) => target.postId === row.id)
      const lastChange = Math.max(row.updatedAt.getTime(), ...own.map(({ target }) => target.updatedAt.getTime()))
      return {
        id: row.id,
        body: row.body,
        status: row.status,
        scheduledAt: row.scheduledAt?.toISOString() ?? null,
        timezone: row.timezone,
        publishedAt: row.publishedAt?.toISOString() ?? null,
        updatedAt: new Date(lastChange).toISOString(),
        media: await Promise.all(media.filter((item) => item.postId === row.id).map((item) => toView(item.asset, item.altText))),
        targets: own.map(({ target, accountName, accountHandle, accountStatus }) => ({
          id: target.id,
          network: target.network,
          accountId: target.socialAccountId,
          accountName,
          accountHandle,
          accountConnected: accountStatus !== "disconnected",
          status: target.status,
          bodyOverride: target.bodyOverride,
          options: target.options,
          attemptCount: target.attemptCount,
          errorMessage: target.errorMessage,
          externalUrl: target.externalUrl,
          runAt: target.runAt?.toISOString() ?? null,
        })),
      }
    }),
  )
}

const postsOf = (userId: string, filter: PostFilter) =>
  and(eq(posts.userId, userId), filter === "all" ? undefined : inArray(posts.status, filterStatuses[filter]))

// What is coming up first for scheduled posts; otherwise the latest change
// first. The id last, so posts that tie keep one order and a page never
// repeats or skips one.
const postOrder = (filter: PostFilter) => [filter === "scheduled" ? asc(posts.scheduledAt) : desc(posts.updatedAt), asc(posts.id)]

/** A creator's latest posts, or of one kind: a short list, as on the studio's home. */
export async function listPosts(db: Db, userId: string, filter: PostFilter = "all", limit = 100): Promise<PostView[]> {
  const rows = await db
    .select()
    .from(posts)
    .where(postsOf(userId, filter))
    .orderBy(...postOrder(filter))
    .limit(limit)
  return loadViews(db, rows)
}

export const GALLERY_PAGE_SIZE = 12

export type PostPage = {
  posts: PostView[]
  /** The page these are, from 1: the one asked for, or the last there is when that is past the end. */
  page: number
  pageCount: number
  total: number
}

/** One page of a creator's posts, or of one kind of them: the gallery's grid.
    Only that page's rows are read, with a count of them all for the way between pages. */
export async function listPostsPage(db: Db, userId: string, filter: PostFilter, page: number, size = GALLERY_PAGE_SIZE): Promise<PostPage> {
  const [{ total }] = await db.select({ total: count() }).from(posts).where(postsOf(userId, filter))
  const pageCount = Math.max(1, Math.ceil(total / size))
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount)
  const rows = await db
    .select()
    .from(posts)
    .where(postsOf(userId, filter))
    .orderBy(...postOrder(filter))
    .limit(size)
    .offset((current - 1) * size)
  return { posts: await loadViews(db, rows), page: current, pageCount, total }
}

/** Posts that happen in a span of time: scheduled for it, or sent in it. For the calendar. */
export async function listPostsBetween(db: Db, userId: string, from: Date, to: Date): Promise<PostView[]> {
  const rows = await db
    .select()
    .from(posts)
    .where(
      and(
        eq(posts.userId, userId),
        or(
          and(eq(posts.status, "scheduled"), gte(posts.scheduledAt, from), lt(posts.scheduledAt, to)),
          and(inArray(posts.status, ["publishing", "published", "partial", "failed"]), gte(posts.updatedAt, from), lt(posts.updatedAt, to)),
        ),
      ),
    )
    .orderBy(asc(sql`coalesce(${posts.scheduledAt}, ${posts.publishedAt}, ${posts.updatedAt})`))
    .limit(500)
  return loadViews(db, rows)
}

export type ScheduleSummary = {
  /** How many posts are waiting for their time. */
  count: number
  /** The first of them to go out. */
  next: { id: string; scheduledAt: string; timezone: string | null } | null
}

/** What is on the schedule, in brief, for the studio's home. */
export async function scheduleSummary(db: Db, userId: string): Promise<ScheduleSummary> {
  const scheduled = and(eq(posts.userId, userId), eq(posts.status, "scheduled"))
  const [[{ total }], [first]] = await Promise.all([
    db.select({ total: count() }).from(posts).where(scheduled),
    db
      .select({ id: posts.id, scheduledAt: posts.scheduledAt, timezone: posts.timezone })
      .from(posts)
      .where(scheduled)
      .orderBy(asc(posts.scheduledAt))
      .limit(1),
  ])
  return {
    count: total,
    // A scheduled post always has its time (the table checks it); the type does not know.
    next: first?.scheduledAt ? { id: first.id, scheduledAt: first.scheduledAt.toISOString(), timezone: first.timezone } : null,
  }
}

export async function getPost(db: Db, userId: string, postId: string): Promise<PostView | null> {
  const rows = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, postId), eq(posts.userId, userId)))
  const [view] = await loadViews(db, rows)
  return view ?? null
}

export async function createDraft(db: Db, userId: string) {
  const [row] = await db.insert(posts).values({ userId }).returning({ id: posts.id })
  return row.id
}

type Resolved = {
  accounts: { id: string; network: string; displayName: string }[]
  assets: MediaAssetRow[]
}

/** The accounts and files the input names, as far as they are really this creator's. */
async function resolve(db: Db, userId: string, input: DraftInput): Promise<Resolved> {
  if (input.media.length > MAX_MEDIA_PER_POST) throw new PostError(`A post can have up to ${MAX_MEDIA_PER_POST} files.`)
  const mediaIds = [...new Set(input.media.map((item) => item.id))]
  const [accounts, assets] = await Promise.all([postableAccounts(db, userId, input.accountIds), readyAssets(db, userId, mediaIds)])
  if (assets.length !== mediaIds.length) throw new PostError("One of the files is no longer there. Remove it and try again.")
  return { accounts, assets }
}

const overrideFor = (input: DraftInput, network: string) => {
  const text = input.overrides[network]
  return typeof text === "string" && text.trim() !== "" ? text : null
}

/** The checks the composer shows, run again where they count: every chosen
    account's network must accept what it is being sent. */
function assertPublishable(input: DraftInput, { accounts, assets }: Resolved) {
  if (accounts.length === 0) throw new PostError("Choose at least one account to publish to.")
  if (accounts.length !== new Set(input.accountIds).size) {
    throw new PostError("One of the chosen accounts is no longer connected. Check the accounts and try again.")
  }
  for (const account of accounts) {
    const rules = getRules(account.network)
    if (!rules) throw new PostError(`${account.displayName} is on a network the studio no longer supports.`)
    const problem = rules
      .validate({
        body: overrideFor(input, account.network) ?? input.body,
        media: assets.filter(postable).map((asset) => ({
          kind: asset.kind,
          mime: asset.mime,
          bytes: asset.bytes,
          width: asset.width,
          height: asset.height,
          durationMs: asset.durationMs,
        })),
        options: input.options[account.network] ?? {},
      })
      .find((issue) => issue.level === "error")
    if (problem) throw new PostError(problem.message)
  }
}

/** Writes the composer's state onto a post whose status has already been checked. */
async function writeContent(tx: Tx, postId: string, input: DraftInput, resolved: Resolved, status: "pending" | "queued", runAt?: Date) {
  await tx.delete(postMedia).where(eq(postMedia.postId, postId))
  if (resolved.assets.length > 0) {
    await tx.insert(postMedia).values(
      resolved.assets.map((asset, position) => ({
        postId,
        mediaAssetId: asset.id,
        position,
        altText:
          input.media
            .find((item) => item.id === asset.id)
            ?.altText?.trim()
            .slice(0, 2000) || null,
      })),
    )
  }
  await tx.delete(postTargets).where(eq(postTargets.postId, postId))
  if (resolved.accounts.length === 0) return []
  return tx
    .insert(postTargets)
    .values(
      resolved.accounts.map((account) => ({
        postId,
        socialAccountId: account.id,
        network: account.network,
        bodyOverride: overrideFor(input, account.network),
        options: input.options[account.network] ?? {},
        status,
        runAt,
      })),
    )
    .returning({ id: postTargets.id })
}

/** Saves the composer's state. Only a draft can be edited. */
export async function saveDraft(db: Db, userId: string, postId: string, input: DraftInput) {
  const resolved = await resolve(db, userId, input)
  await db.transaction(async (tx) => {
    const [post] = await tx
      .update(posts)
      .set({ body: input.body, updatedAt: new Date() })
      .where(and(eq(posts.id, postId), eq(posts.userId, userId), eq(posts.status, "draft")))
      .returning({ id: posts.id })
    if (!post) throw new PostError("This post can no longer be edited.")
    await writeContent(tx, postId, input, resolved, "pending")
  })
}

/* Publish at once: the draft becomes `publishing` and each chosen account
   gets a target the worker will pick up on its next pass. Nothing is sent
   from here. */
export async function publishNow(db: Db, userId: string, postId: string, input: DraftInput, now = new Date()) {
  const resolved = await resolve(db, userId, input)
  assertPublishable(input, resolved)
  await db.transaction(async (tx) => {
    const [post] = await tx
      .update(posts)
      .set({ body: input.body, status: "publishing", scheduledAt: null, updatedAt: now })
      .where(and(eq(posts.id, postId), eq(posts.userId, userId), eq(posts.status, "draft")))
      .returning({ id: posts.id })
    if (!post) throw new PostError("This post has already been sent or no longer exists.")
    const created = await writeContent(tx, postId, input, resolved, "queued", now)
    await logEvents(
      tx,
      created.map((target) => ({ id: target.id, from: null, to: "queued", detail: { reason: "publish now" } })),
    )
  })
}

const YEAR_MS = 366 * 24 * 60 * 60_000

function assertSchedulable(at: Date, now: Date) {
  if (Number.isNaN(at.getTime())) throw new PostError("Choose a date and time.")
  if (at.getTime() <= now.getTime()) throw new PostError("That time has already passed. Choose a later one, or publish now.")
  if (at.getTime() - now.getTime() > YEAR_MS) throw new PostError("A post can be scheduled up to a year ahead.")
}

/* Schedule: the draft becomes `scheduled` with its targets waiting. The
   worker starts it when the time comes (releaseDuePosts). It is checked
   now, so a post that could never go out is refused while its author is
   still looking at it. */
export async function schedulePost(
  db: Db,
  userId: string,
  postId: string,
  input: DraftInput,
  when: { at: Date; timezone: string | null },
  now = new Date(),
) {
  assertSchedulable(when.at, now)
  const resolved = await resolve(db, userId, input)
  assertPublishable(input, resolved)
  await db.transaction(async (tx) => {
    const [post] = await tx
      .update(posts)
      .set({ body: input.body, status: "scheduled", scheduledAt: when.at, timezone: when.timezone, updatedAt: now })
      .where(and(eq(posts.id, postId), eq(posts.userId, userId), eq(posts.status, "draft")))
      .returning({ id: posts.id })
    if (!post) throw new PostError("This post has already been sent or scheduled.")
    await writeContent(tx, postId, input, resolved, "pending")
  })
}

/** Moves a scheduled post to another time. Refused once it has started. */
export async function reschedulePost(
  db: Db,
  userId: string,
  postId: string,
  when: { at: Date; timezone: string | null },
  now = new Date(),
) {
  assertSchedulable(when.at, now)
  const moved = await db
    .update(posts)
    .set({ scheduledAt: when.at, timezone: when.timezone, updatedAt: now })
    .where(and(eq(posts.id, postId), eq(posts.userId, userId), eq(posts.status, "scheduled")))
    .returning({ id: posts.id })
  if (moved.length === 0) throw new PostError("This post is no longer scheduled: it has started publishing or was changed.")
}

/** Takes a post off the schedule and makes it a draft again, to edit or drop. */
export async function unschedulePost(db: Db, userId: string, postId: string, now = new Date()) {
  const moved = await db
    .update(posts)
    .set({ status: "draft", scheduledAt: null, updatedAt: now })
    .where(and(eq(posts.id, postId), eq(posts.userId, userId), eq(posts.status, "scheduled")))
    .returning({ id: posts.id })
  if (moved.length === 0) throw new PostError("This post is no longer scheduled: it has started publishing or was changed.")
}

async function ownTarget(tx: Tx, userId: string, targetId: string) {
  const [owned] = await tx
    .select({ id: postTargets.id, postId: postTargets.postId, status: postTargets.status })
    .from(postTargets)
    .innerJoin(posts, eq(posts.id, postTargets.postId))
    .where(and(eq(postTargets.id, targetId), eq(posts.userId, userId)))
    .for("update", { of: postTargets })
  return owned
}

/* Try one account again. Allowed for a target that failed, and for one
   whose outcome is unknown once the creator has looked and decided the
   post did not go out. The attempt count starts over. */
export async function retryTarget(db: Db, userId: string, targetId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    const owned = await ownTarget(tx, userId, targetId)
    if (!owned || (owned.status !== "failed" && owned.status !== "uncertain")) {
      throw new PostError("This post is not waiting to be retried.")
    }
    await tx
      .update(postTargets)
      .set({
        status: "queued",
        runAt: now,
        attemptCount: 0,
        remoteHandle: null,
        errorCode: null,
        errorMessage: null,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(postTargets.id, targetId))
    await logEvents(tx, [{ id: targetId, from: owned.status, to: "queued", detail: { reason: "retried by the creator" } }])
    await settlePost(tx, owned.postId, now)
  })
}

/* The other way to settle a target whose outcome is unknown: the creator
   has looked at the account and the post is there. */
export async function markTargetPublished(db: Db, userId: string, targetId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    const owned = await ownTarget(tx, userId, targetId)
    if (!owned || owned.status !== "uncertain") throw new PostError("This post is not waiting to be settled.")
    await tx
      .update(postTargets)
      .set({ status: "published", publishedAt: now, errorCode: null, errorMessage: null, lockedUntil: null, runAt: null, updatedAt: now })
      .where(eq(postTargets.id, targetId))
    await logEvents(tx, [{ id: targetId, from: "uncertain", to: "published", detail: { reason: "confirmed by the creator" } }])
    await settlePost(tx, owned.postId, now)
  })
}

/** Deletes a post, and with it the files only it used: they leave the
    bucket now, not at the next clean-up. Not while the worker may be sending it. */
export async function deletePost(db: Db, userId: string, postId: string) {
  const files = await db.select({ id: postMedia.mediaAssetId }).from(postMedia).where(eq(postMedia.postId, postId))
  const deleted = await db
    .delete(posts)
    .where(and(eq(posts.id, postId), eq(posts.userId, userId), sql`${posts.status} <> 'publishing'`))
    .returning({ id: posts.id })
  if (deleted.length === 0) throw new PostError("This post is being published and cannot be deleted yet.")
  // Asks again which of them are on no post, and whose they are, so a file
  // shared with another post, or someone else's, is never touched.
  await discardUnused(
    db,
    userId,
    files.map((file) => file.id),
  )
}

/* Takes from the targets chosen what a network said about the posts sent
   there: the id and link of what was published, wherever they are written,
   and the handle of an upload. The targets stay, with how they went. */
async function unlinkTargets(tx: Tx, which: SQL | undefined) {
  const ids = (await tx.select({ id: postTargets.id }).from(postTargets).where(which)).map((target) => target.id)
  if (ids.length === 0) return
  await tx
    .update(postTargetEvents)
    .set({ detail: sql`${postTargetEvents.detail} - 'externalPostId'` })
    .where(inArray(postTargetEvents.postTargetId, ids))
  await tx.update(postTargets).set({ externalPostId: null, externalUrl: null, remoteHandle: null }).where(inArray(postTargets.id, ids))
}

/** The network's own ids of the posts sent to an account, as far as the
    studio holds them: what there is to ask the network about again. */
export async function sentPostIds(db: Executor, accountId: string): Promise<string[]> {
  const sent = await db
    .select({ id: postTargets.externalPostId })
    .from(postTargets)
    .where(and(eq(postTargets.socialAccountId, accountId), isNotNull(postTargets.externalPostId)))
  return [...new Set(sent.flatMap((target) => (target.id ? [target.id] : [])))]
}

/* Puts right what the studio holds about the posts sent to an account,
   once the network has been asked about them again
   (lib/publish/recheck.ts). A post the network no longer has (`gone`: a
   video deleted there) keeps its place in the studio and loses the id and
   link that now lead nowhere. And the handle of an upload, which has no
   use once the upload has ended, is dropped from the account's settled
   posts. */
export async function forgetLostPosts(tx: Tx, accountId: string, gone: string[]) {
  const here = eq(postTargets.socialAccountId, accountId)
  if (gone.length > 0) await unlinkTargets(tx, and(here, inArray(postTargets.externalPostId, gone)))
  await tx
    .update(postTargets)
    .set({ remoteHandle: null })
    .where(and(here, inArray(postTargets.status, ["published", "failed", "uncertain"]), isNotNull(postTargets.remoteHandle)))
}

/* Disconnects an account. On most networks that only forgets its sign-in
   (forgetAccount), and its posts stay as they are. On a network whose
   rules ask for more (YouTube; NetworkRules.forgetsOnDisconnect) the
   studio also forgets what the network said about the account, and here
   deals with the posts that name it:

   - A post not yet sent (a draft, or scheduled) loses the account. If
     that leaves it going nowhere it is deleted, files and all; if it also
     goes to other accounts it stays, for them.
   - Any other post stays, with the record of how it went, and shows the
     account as disconnected. It loses only what the network said about
     it: the id and link of what was published, and the handle of an
     upload still in progress.

   Then the network is told the studio's access is over, where it has a
   call for that. Nothing changes on the network: what was published
   there stays there.

   The creator's Disconnect button calls this, and so does the studio
   itself for a YouTube channel it has lost its access to
   (lib/publish/recheck.ts). */
export async function disconnectAccount(db: Db, userId: string, accountId: string) {
  let files: string[] = []
  const revoke = await db.transaction((tx) =>
    forgetAccount(tx, userId, accountId, async () => {
      const here = eq(postTargets.socialAccountId, accountId)
      // Locked, so the worker cannot start a scheduled one meanwhile.
      const unsent = await tx
        .select({ id: posts.id })
        .from(posts)
        .where(
          and(
            inArray(posts.status, ["draft", "scheduled"]),
            inArray(posts.id, tx.select({ id: postTargets.postId }).from(postTargets).where(here)),
          ),
        )
        .for("update")
      const unsentIds = unsent.map((post) => post.id)
      if (unsentIds.length > 0) {
        await tx.delete(postTargets).where(and(here, inArray(postTargets.postId, unsentIds)))
        const emptied = await tx
          .select({ id: posts.id })
          .from(posts)
          .where(
            and(
              inArray(posts.id, unsentIds),
              notExists(
                tx
                  .select({ one: sql`1` })
                  .from(postTargets)
                  .where(eq(postTargets.postId, posts.id)),
              ),
            ),
          )
        const gone = emptied.map((post) => post.id)
        if (gone.length > 0) {
          files = (await tx.select({ id: postMedia.mediaAssetId }).from(postMedia).where(inArray(postMedia.postId, gone))).map(
            (file) => file.id,
          )
          await tx.delete(posts).where(inArray(posts.id, gone))
        }
      }

      await unlinkTargets(tx, here)
    }),
  )
  // As in deletePost: only the files no other post uses leave the bucket.
  await discardUnused(db, userId, [...new Set(files)])
  await revoke?.()
}
