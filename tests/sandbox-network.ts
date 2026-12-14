import { randomUUID } from "node:crypto"

import type { Db } from "@/lib/db"
import { socialAccounts } from "@/lib/db/schema"
import {
  countGraphemes,
  FatalError,
  RetryableError,
  UnknownOutcomeError,
  validateCommon,
  type NetworkAdapter,
  type NetworkRules,
  type PublishResult,
} from "@/lib/publish/types"

/* A pretend network, for the tests alone: it posts nowhere, and the app
   does not know it. tests/setup.ts adds it to the two registries for the
   length of a test run. Words in a post's text steer what it does, so a
   test can ask for a rejection, a retry or a slow video by writing one.

   It keeps no state of its own: everything it needs to decide is in the
   job (the text, the attempt number, the handle it returned earlier), like
   a real adapter resuming after a restart. */

const base: Omit<NetworkRules, "validate"> = {
  id: "sandbox",
  name: "Sandbox",
  // Never used: its accounts are put straight into the database (below).
  connect: { kind: "credentials", intro: "", fields: [] },
  maxChars: 280,
  textOnly: true,
  textRequired: false,
  media: {
    maxImages: 4,
    maxVideos: 1,
    mixed: false,
    imageMimes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    videoMimes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 20_000_000,
    maxVideoBytes: 1_000_000_000,
    maxVideoSeconds: null,
  },
  options: [],
  countText: countGraphemes,
}

export const sandboxRules: NetworkRules = { ...base, validate: (draft) => validateCommon(base, draft) }

const published = (): PublishResult => ({
  status: "published",
  externalPostId: `sandbox-${randomUUID()}`,
  externalUrl: null,
})

/* What a post's text makes it do:
   [fail]        every account rejects the post
   [partial]     the second account rejects it, the first takes it
   [retry]       fails twice with a temporary error, then goes out
   [processing]  is accepted, then takes two checks to finish
   [unknown]     the attempt breaks with the outcome unknown
   [outage]      the network answers with an error of its own while taking the post */
export const sandboxAdapter: NetworkAdapter = {
  id: "sandbox",
  isConfigured: () => true,
  connect: {
    kind: "credentials",
    connect: async () => {
      throw new Error("The sandbox has nothing to sign in to.")
    },
  },

  async publish(job) {
    const text = job.body
    if (text.includes("[fail]")) {
      throw new FatalError("The sandbox rejected this post because it contains [fail].", { code: "sandbox_rejected" })
    }
    if (text.includes("[partial]") && job.account.externalId === "sandbox-b") {
      throw new FatalError("The second sandbox account rejected this post because it contains [partial].", {
        code: "sandbox_rejected",
      })
    }
    if (text.includes("[retry]") && job.attempt <= 2) {
      throw new RetryableError(`The sandbox is busy (attempt ${job.attempt} of a post containing [retry]).`, {
        code: "sandbox_busy",
        retryAfterMs: 3_000,
      })
    }
    if (text.includes("[unknown]")) {
      throw new Error("The sandbox connection dropped mid-request (the post contains [unknown]).")
    }
    if (text.includes("[outage]")) {
      const error = new UnknownOutcomeError("The sandbox failed while taking the post (it contains [outage]).")
      error.report = { status: 500, code: 2, trace: "sandbox-trace" }
      throw error
    }
    if (text.includes("[processing]")) {
      return { status: "processing", handle: { checks: 0 }, checkAfterMs: 3_000 }
    }
    return published()
  },

  async checkStatus(_job, handle) {
    const checks = (handle as { checks?: number } | null)?.checks ?? 0
    if (checks < 1) return { status: "processing", handle: { checks: checks + 1 }, checkAfterMs: 3_000 }
    return published()
  },
}

/** Gives a creator two sandbox accounts. Two, so a post can succeed on one
    and fail on the other. */
export async function ensureSandboxAccounts(db: Db, userId: string) {
  await db
    .insert(socialAccounts)
    .values([
      { userId, network: "sandbox", externalId: "sandbox-a", handle: "sandbox.one", displayName: "Sandbox One" },
      { userId, network: "sandbox", externalId: "sandbox-b", handle: "sandbox.two", displayName: "Sandbox Two" },
    ])
    .onConflictDoNothing()
}
