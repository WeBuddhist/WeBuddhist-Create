import { postable } from "@/lib/media-rules"
import "server-only"
import { and, eq, inArray, lte, sql } from "drizzle-orm"

import type { Db, Executor, Tx } from "@/lib/db"
import {
  mediaAssets,
  postMedia,
  posts,
  postTargetEvents,
  postTargets,
  socialAccounts,
  type PostTargetRow,
  type PostTargetStatus,
} from "@/lib/db/schema"
import { getAdapter } from "@/lib/publish/adapters"
import { MAX_ATTEMPTS, retryDelayMs } from "@/lib/publish/backoff"
import { derivePostStatus } from "@/lib/publish/settle"
import {
  FatalError,
  PublishError,
  ReauthError,
  RetryableError,
  UnknownOutcomeError,
  type JobMedia,
  type NetworkReport,
  type PublishJob,
  type PublishResult,
} from "@/lib/publish/types"
import { expireAccessToken, getFreshAccessToken, markNeedsReauth } from "@/lib/social-accounts"
import * as storage from "@/lib/storage"

/* The publisher's engine. Everything that leaves the studio for a social
   network goes through runDueWork, whether it was published "now" or on a
   schedule. It works from the database alone, so it can be called from
   anywhere and by more than one process: rows are claimed with
   FOR UPDATE SKIP LOCKED and held under a lease.

   One pass:
     1. release  scheduled posts whose time has come start publishing
     2. recover  targets whose worker vanished are put right
     3. claim    due targets are taken, a few at a time
     4. run      each goes to its network's adapter
     5. settle   each post's status is worked out from its targets  */

/** How long a worker may hold a target before it is presumed gone. */
const LEASE_MS = 10 * 60_000
/** A post the network is still "processing" after this long has failed. */
const PROCESSING_TIMEOUT_MS = 60 * 60_000
/** How many targets one pass takes on. */
const BATCH = 6

export type RunSummary = { released: number; recovered: number; ran: number }

export async function runDueWork(db: Db, now: () => Date = () => new Date()): Promise<RunSummary> {
  const released = await releaseDuePosts(db, now())
  const recovered = await recoverAbandoned(db, now())
  const claimed = await claimDueTargets(db, now())

  // One at a time per account, so a creator's posts reach a network in
  // order and its rate limits are not hit from two sides; accounts run
  // side by side.
  const byAccount = new Map<string, PostTargetRow[]>()
  for (const target of claimed) {
    byAccount.set(target.socialAccountId, [...(byAccount.get(target.socialAccountId) ?? []), target])
  }
  await Promise.all(
    [...byAccount.values()].map(async (targets) => {
      for (const target of targets) await runTarget(db, target, now)
    }),
  )
  return { released, recovered, ran: claimed.length }
}

/* 1. Scheduled posts whose time has come. The post and its targets change
   together, so a post is never "publishing" with nothing queued. */
async function releaseDuePosts(db: Db, now: Date) {
  return db.transaction(async (tx) => {
    const due = await tx
      .select({ id: posts.id })
      .from(posts)
      .where(and(eq(posts.status, "scheduled"), lte(posts.scheduledAt, now)))
      .orderBy(posts.scheduledAt)
      .limit(50)
      .for("update", { skipLocked: true })
    if (due.length === 0) return 0
    const ids = due.map((post) => post.id)
    await tx.update(posts).set({ status: "publishing", updatedAt: now }).where(inArray(posts.id, ids))
    const queued = await tx
      .update(postTargets)
      .set({ status: "queued", runAt: now, updatedAt: now })
      .where(and(inArray(postTargets.postId, ids), eq(postTargets.status, "pending")))
      .returning({ id: postTargets.id })
    await logEvents(
      tx,
      queued.map((t) => ({ id: t.id, from: "pending", to: "queued", detail: { reason: "scheduled time reached" } })),
    )
    // A scheduled post with no targets would otherwise stay "publishing" for ever.
    for (const id of ids) await settlePost(tx, id, now)
    return ids.length
  })
}

/* 2. A target still "publishing" after its lease ran out belonged to a
   worker that crashed or was stopped. If the network had already given us
   a handle, asking it again is safe. If not, nobody knows whether the post
   went out, and posting again could post twice: it is left for the creator. */
async function recoverAbandoned(db: Db, now: Date) {
  return db.transaction(async (tx) => {
    const lost = await tx
      .select()
      .from(postTargets)
      .where(and(eq(postTargets.status, "publishing"), lte(postTargets.lockedUntil, now)))
      .limit(50)
      .for("update", { skipLocked: true })
    for (const target of lost) {
      if (target.remoteHandle != null) {
        await move(tx, target, "processing", now, { runAt: now, lockedUntil: null }, { reason: "worker lost, resuming" })
      } else {
        await move(
          tx,
          target,
          "uncertain",
          now,
          {
            lockedUntil: null,
            errorCode: "interrupted",
            errorMessage:
              "The studio was interrupted while sending this post, so it cannot tell whether it went out. Check the account, then mark it published or try again.",
          },
          { reason: "worker lost with no handle" },
        )
      }
      await settlePost(tx, target.postId, now)
    }
    return lost.length
  })
}

/* 3. Take due targets and mark them ours. Targets of an account that
   already has one in flight wait their turn. */
async function claimDueTargets(db: Db, now: Date): Promise<PostTargetRow[]> {
  return db.transaction(async (tx) => {
    const due = await tx
      .select()
      .from(postTargets)
      .where(
        and(
          inArray(postTargets.status, ["queued", "processing"]),
          lte(postTargets.runAt, now),
          sql`not exists (
            select 1 from post_targets busy
            where busy.social_account_id = ${postTargets.socialAccountId} and busy.status = 'publishing'
          )`,
        ),
      )
      .orderBy(postTargets.runAt)
      .limit(BATCH)
      .for("update", { skipLocked: true })

    const claimed: PostTargetRow[] = []
    for (const target of due) {
      // A queued target is about to make a publish attempt; a processing
      // one is only going to be asked about, which costs no attempt.
      const attempting = target.status === "queued"
      const updated = await move(
        tx,
        target,
        "publishing",
        now,
        {
          lockedUntil: new Date(now.getTime() + LEASE_MS),
          runAt: null,
          ...(attempting ? { attemptCount: target.attemptCount + 1, lastAttemptAt: now } : {}),
        },
        attempting ? { attempt: target.attemptCount + 1 } : { reason: "status check" },
      )
      // What it was before the claim decides what the worker does with it.
      claimed.push({ ...updated, status: target.status })
    }
    return claimed
  })
}

/* 4. Hand one claimed target to its adapter and record what came of it.
   `target.status` here is what it was before the claim: queued (publish)
   or processing (ask how it is going). */
async function runTarget(db: Db, target: PostTargetRow, now: () => Date) {
  const checking = target.status === "processing"
  let outcome: Outcome
  try {
    const adapter = getAdapter(target.network)
    if (!adapter) throw new FatalError(`The studio no longer supports "${target.network}".`, { code: "unknown_network" })
    const job = await loadJob(db, target, now)
    if (checking) {
      const waited = now().getTime() - (target.lastAttemptAt?.getTime() ?? now().getTime())
      if (waited > PROCESSING_TIMEOUT_MS) {
        throw new FatalError("The network did not finish processing this post within an hour.", { code: "processing_timeout" })
      }
      outcome = { kind: "result", result: await adapter.checkStatus(job, target.remoteHandle) }
    } else {
      outcome = { kind: "result", result: await adapter.publish(job) }
    }
  } catch (error) {
    outcome = { kind: "error", error }
  }

  const at = now()
  await db.transaction(async (tx) => {
    // Only the worker that still holds the lease may write the result.
    const [held] = await tx
      .select()
      .from(postTargets)
      .where(and(eq(postTargets.id, target.id), eq(postTargets.status, "publishing")))
      .for("update")
    if (!held) return
    await applyOutcome(tx, held, outcome, checking, at)
    await settlePost(tx, held.postId, at)
  })
}

type Outcome = { kind: "result"; result: PublishResult } | { kind: "error"; error: unknown }

async function applyOutcome(tx: Tx, target: PostTargetRow, outcome: Outcome, checking: boolean, now: Date) {
  const cleared = { lockedUntil: null, errorCode: null, errorMessage: null }

  if (outcome.kind === "result") {
    const { result } = outcome
    if (result.status === "published") {
      return move(
        tx,
        target,
        "published",
        now,
        { ...cleared, runAt: null, externalPostId: result.externalPostId, externalUrl: result.externalUrl, publishedAt: now },
        { externalPostId: result.externalPostId },
      )
    }
    return move(
      tx,
      target,
      "processing",
      now,
      { ...cleared, remoteHandle: result.handle, runAt: new Date(now.getTime() + result.checkAfterMs) },
      { checkAfterMs: result.checkAfterMs },
    )
  }

  const { error } = outcome
  const message = error instanceof Error ? error.message : String(error)
  // What the network itself reported, kept beside our reading of it.
  const said = error instanceof PublishError && error.report ? { network: error.report } : {}

  if (error instanceof ReauthError) {
    // Already marked when the token could not be renewed; marked here when
    // the network turned the token down mid-request.
    await markNeedsReauth(tx, target.socialAccountId, message)
    return move(
      tx,
      target,
      "failed",
      now,
      {
        lockedUntil: null,
        runAt: null,
        errorCode: error.code,
        errorMessage: `${message} Connect the account again, then try this post again.`,
      },
      { code: error.code, message, ...said },
    )
  }

  if (error instanceof UnknownOutcomeError) return uncertain(tx, target, now, message, said)

  // The stored expiry was wrong; make the next attempt renew the token first.
  if (error instanceof RetryableError && error.code === "token_expired") await expireAccessToken(tx, target.socialAccountId)

  if (error instanceof FatalError) {
    return move(
      tx,
      target,
      "failed",
      now,
      { lockedUntil: null, runAt: null, errorCode: error.code, errorMessage: message },
      { code: error.code, message, ...said },
    )
  }

  if (error instanceof RetryableError) {
    if (checking) {
      // Asking again is free; the hour's limit above ends it if it never works.
      const delay = retryDelayMs(1, error.retryAfterMs)
      return move(
        tx,
        target,
        "processing",
        now,
        { lockedUntil: null, runAt: new Date(now.getTime() + delay) },
        { code: error.code, message, retryInMs: delay, ...said },
      )
    }
    if (target.attemptCount >= MAX_ATTEMPTS) {
      return move(
        tx,
        target,
        "failed",
        now,
        { lockedUntil: null, runAt: null, errorCode: error.code, errorMessage: `${message} (gave up after ${MAX_ATTEMPTS} tries)` },
        { code: error.code, message, gaveUp: true, ...said },
      )
    }
    const delay = retryDelayMs(target.attemptCount, error.retryAfterMs)
    return move(
      tx,
      target,
      "queued",
      now,
      { lockedUntil: null, runAt: new Date(now.getTime() + delay), errorCode: error.code, errorMessage: message },
      { code: error.code, message, retryInMs: delay, ...said },
    )
  }

  // Something the adapter did not expect. While asking about a post that
  // is already with the network, asking again is safe. While publishing,
  // the request may or may not have landed: never guess, never repeat.
  if (checking) {
    const delay = retryDelayMs(1)
    return move(
      tx,
      target,
      "processing",
      now,
      { lockedUntil: null, runAt: new Date(now.getTime() + delay) },
      { code: "check_failed", message, retryInMs: delay },
    )
  }
  return uncertain(tx, target, now, message)
}

function uncertain(tx: Tx, target: PostTargetRow, now: Date, message: string, said: { network?: NetworkReport } = {}) {
  return move(
    tx,
    target,
    "uncertain",
    now,
    {
      lockedUntil: null,
      runAt: null,
      errorCode: "unknown_outcome",
      errorMessage: `Sending this post broke off before the network answered, so it may or may not have gone out: ${message}`,
    },
    { code: "unknown_outcome", message, ...said },
  )
}

async function loadJob(db: Db, target: PostTargetRow, now: () => Date): Promise<PublishJob> {
  const [row] = await db
    .select({ body: posts.body, account: socialAccounts })
    .from(postTargets)
    .innerJoin(posts, eq(posts.id, postTargets.postId))
    .innerJoin(socialAccounts, eq(socialAccounts.id, postTargets.socialAccountId))
    .where(eq(postTargets.id, target.id))
  if (!row) throw new FatalError("This post or its account no longer exists.", { code: "missing" })
  if (row.account.status !== "active") {
    throw new FatalError(`${row.account.displayName} is no longer connected. Connect it again, then retry.`, {
      code: "reauth_required",
    })
  }

  const files = await db
    .select({ asset: mediaAssets, altText: postMedia.altText })
    .from(postMedia)
    .innerJoin(mediaAssets, eq(mediaAssets.id, postMedia.mediaAssetId))
    .where(eq(postMedia.postId, target.postId))
    .orderBy(postMedia.position)
  const media: JobMedia[] = files.flatMap(({ asset, altText }) => {
    if (!postable(asset)) return []
    return [
      {
        id: asset.id,
        kind: asset.kind,
        mime: asset.mime,
        bytes: asset.bytes,
        width: asset.width,
        height: asset.height,
        durationMs: asset.durationMs,
        altText,
        filename: asset.originalFilename,
        pullUrl: () => storage.presignGet(asset.storageKey, 2 * 60 * 60),
        read: (range) => storage.read(asset.storageKey, range),
        stream: () => storage.stream(asset.storageKey),
      },
    ]
  })

  return {
    targetId: target.id,
    body: target.bodyOverride ?? row.body,
    options: target.options,
    media,
    attempt: target.attemptCount,
    account: {
      id: row.account.id,
      externalId: row.account.externalId,
      handle: row.account.handle,
      meta: row.account.meta,
      // Renewed here if it is about to run out; ReauthError if it cannot be.
      accessToken: await getFreshAccessToken(db, row.account.id, now()),
    },
    // Pushes the lease out, for as long as this worker still holds it.
    heartbeat: async () => {
      await db
        .update(postTargets)
        .set({ lockedUntil: new Date(now().getTime() + LEASE_MS) })
        .where(and(eq(postTargets.id, target.id), eq(postTargets.status, "publishing")))
    },
  }
}

/** Changes a target's status and writes the line of history for it. */
async function move(
  tx: Executor,
  target: PostTargetRow,
  to: PostTargetStatus,
  now: Date,
  changes: Partial<typeof postTargets.$inferInsert>,
  detail?: Record<string, unknown>,
): Promise<PostTargetRow> {
  const [updated] = await tx
    .update(postTargets)
    .set({ ...changes, status: to, updatedAt: now })
    .where(eq(postTargets.id, target.id))
    .returning()
  await logEvents(tx, [{ id: target.id, from: target.status, to, detail }])
  return updated
}

export async function logEvents(
  tx: Executor,
  events: { id: string; from: PostTargetStatus | null; to: PostTargetStatus; detail?: Record<string, unknown> }[],
) {
  if (events.length === 0) return
  await tx
    .insert(postTargetEvents)
    .values(events.map((event) => ({ postTargetId: event.id, fromStatus: event.from, toStatus: event.to, detail: event.detail })))
}

/* 5. Work out a post's status from its targets. The one place that sets
   published / partial / failed, called after anything changes a target of
   a post that has started publishing. */
export async function settlePost(tx: Executor, postId: string, now: Date) {
  const [post] = await tx.select({ status: posts.status }).from(posts).where(eq(posts.id, postId)).for("update")
  if (!post || post.status === "draft" || post.status === "scheduled") return
  const targets = await tx.select({ status: postTargets.status }).from(postTargets).where(eq(postTargets.postId, postId))
  const status = derivePostStatus(targets.map((target) => target.status))
  if (status === post.status) return
  const reached = status === "published" || status === "partial"
  await tx
    .update(posts)
    .set({ status, updatedAt: now, ...(reached ? { publishedAt: now } : {}) })
    .where(eq(posts.id, postId))
}
