import { eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { mediaAssets, postMedia, users } from "@/lib/db/schema"
import { cleanUpMedia, completeUpload, createUpload, deleteAsset, partUrls } from "@/lib/media"
import { createDraft, deletePost, disconnectAccount, saveDraft } from "@/lib/posts"
import { listAccounts } from "@/lib/social-accounts"
import { resetStorage } from "@/lib/storage"
import { findOrCreateUser } from "@/lib/users"
import { startFakeS3 } from "@/tests/fake-s3"
import { ensureSandboxAccounts, sandboxRules } from "@/tests/sandbox-network"

/* Uploads from the first request to a ready file, against a stand-in for
   S3. The test plays the browser: it PUTs the bytes to the signed address
   it was given. */

let s3: Awaited<ReturnType<typeof startFakeS3>>
let userId: string

const png = (width: number, height: number, size = 64) => {
  const bytes = Buffer.alloc(size)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes)
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}
const put = (url: string, body: Buffer, type?: string) =>
  fetch(url, { method: "PUT", body: body as BodyInit, headers: type ? { "Content-Type": type } : {} })

beforeAll(async () => {
  s3 = await startFakeS3()
  s3.use()
  resetStorage()
})
afterAll(async () => {
  await s3.stop()
  await db().$client.end()
})
beforeEach(async () => {
  await db().delete(users)
  s3.objects.clear()
  userId = (await findOrCreateUser(db(), { uid: "google-oauth2|1", email: "tenzin@example.com", name: "Tenzin", picture: null })).id
})

describe("uploading a file", () => {
  it("takes an image in one request and trusts the file, not the browser, for its size", async () => {
    const file = png(1920, 1080)
    const plan = await createUpload(db(), userId, { filename: "stupa.png", mime: "image/png", bytes: file.length, width: 1, height: 1 })
    expect(plan.upload.type).toBe("single")
    if (plan.upload.type !== "single") return
    expect(plan.upload.url).toContain(`/studio-test/media/${userId}/${plan.assetId}/original.png`)

    await put(plan.upload.url, file, "image/png")
    const ready = await completeUpload(db(), userId, plan.assetId)
    expect(ready).toMatchObject({ kind: "image", width: 1920, height: 1080, filename: "stupa.png", bytes: file.length })
    expect(ready.url).toContain("X-Amz-Signature")
  })

  it("takes a large video in parts", async () => {
    const file = Buffer.alloc(33_000_000)
    file.write("\0\0\0\x18ftypmp42", "latin1")
    const plan = await createUpload(db(), userId, {
      filename: "talk.mp4",
      mime: "video/mp4",
      bytes: file.length,
      width: 1080,
      height: 1920,
      durationMs: 60_000,
    })
    expect(plan.upload).toEqual({ type: "multipart", partBytes: 8_000_000, partCount: 5 })

    const urls = await partUrls(db(), userId, plan.assetId, [1, 2, 3, 4, 5, 6, 0])
    expect(urls.map((part) => part.partNumber)).toEqual([1, 2, 3, 4, 5])
    const parts = []
    for (const { partNumber, url } of urls) {
      const response = await put(url, file.subarray((partNumber - 1) * 8_000_000, partNumber * 8_000_000))
      parts.push({ partNumber, etag: response.headers.get("etag")! })
    }
    const ready = await completeUpload(db(), userId, plan.assetId, parts)
    expect(ready).toMatchObject({ kind: "video", bytes: 33_000_000, width: 1080, height: 1920, durationMs: 60_000 })
  })

  it("throws away a file that is not what was announced", async () => {
    const wrongSize = await createUpload(db(), userId, { filename: "a.png", mime: "image/png", bytes: 100 })
    if (wrongSize.upload.type === "single") await put(wrongSize.upload.url, png(1, 1, 64), "image/png")
    await expect(completeUpload(db(), userId, wrongSize.assetId)).rejects.toThrow(/not the size/)

    const wrongKind = await createUpload(db(), userId, { filename: "a.png", mime: "image/png", bytes: 20 })
    if (wrongKind.upload.type === "single") await put(wrongKind.upload.url, Buffer.from("#!/bin/sh\nrm -rf /\n\n"), "image/png")
    await expect(completeUpload(db(), userId, wrongKind.assetId)).rejects.toThrow(/not the kind/)

    expect(s3.objects.size).toBe(0)
    const rows = await db().select({ status: mediaAssets.status }).from(mediaAssets)
    expect(rows.map((row) => row.status)).toEqual(["failed", "failed"])
  })

  it("refuses what it does not store, what is too big, and what would pass the quota", async () => {
    await expect(createUpload(db(), userId, { filename: "a.pdf", mime: "application/pdf", bytes: 10 })).rejects.toThrow(/takes JPEG/)
    await expect(createUpload(db(), userId, { filename: "a.png", mime: "image/png", bytes: 21_000_000 })).rejects.toThrow(/up to 20 MB/)
    for (let i = 0; i < 5; i++) await createUpload(db(), userId, { filename: `${i}.mp4`, mime: "video/mp4", bytes: 1_000_000_000 })
    await expect(createUpload(db(), userId, { filename: "one-more.mp4", mime: "video/mp4", bytes: 1_000 })).rejects.toThrow(/5,000 MB/)
  })

  it("keeps one creator out of another's uploads", async () => {
    const other = await findOrCreateUser(db(), { uid: "google-oauth2|2", email: "pema@example.com", name: null, picture: null })
    const plan = await createUpload(db(), userId, { filename: "a.png", mime: "image/png", bytes: 64 })
    await expect(completeUpload(db(), other.id, plan.assetId)).rejects.toThrow(/no longer in progress/)
    await expect(partUrls(db(), other.id, plan.assetId, [1])).rejects.toThrow(/no longer in progress/)
  })
})

describe("keeping the bucket tidy", () => {
  async function ready(name = "a.png") {
    const file = png(10, 10)
    const plan = await createUpload(db(), userId, { filename: name, mime: "image/png", bytes: file.length })
    if (plan.upload.type === "single") await put(plan.upload.url, file, "image/png")
    return (await completeUpload(db(), userId, plan.assetId)).id
  }

  it("deletes a file no post uses, and refuses one a post does", async () => {
    const free = await ready()
    const used = await ready("b.png")
    const postId = await createDraft(db(), userId)
    await saveDraft(db(), userId, postId, {
      body: "",
      accountIds: [],
      media: [{ id: used, altText: "A lamp" }],
      overrides: {},
      options: {},
    })
    expect(await db().select().from(postMedia)).toMatchObject([{ mediaAssetId: used, position: 0, altText: "A lamp" }])

    await deleteAsset(db(), userId, free)
    await expect(deleteAsset(db(), userId, used)).rejects.toThrow(/A post, a story or the Clipper is using/)
    expect(s3.objects.size).toBe(1)
  })

  it("takes a deleted post's files out of the bucket at once, except one another post still uses", async () => {
    const own = await ready()
    const shared = await ready("shared.png")
    const media = (ids: string[]) => ({
      body: "",
      accountIds: [],
      media: ids.map((id) => ({ id, altText: null })),
      overrides: {},
      options: {},
    })
    const doomed = await createDraft(db(), userId)
    await saveDraft(db(), userId, doomed, media([own, shared]))
    const other = await createDraft(db(), userId)
    await saveDraft(db(), userId, other, media([shared]))
    expect(s3.objects.size).toBe(2)

    await deletePost(db(), userId, doomed)
    expect(await db().select({ id: mediaAssets.id }).from(mediaAssets)).toEqual([{ id: shared }])
    expect([...s3.objects.keys()]).toEqual([expect.stringContaining(shared)])

    await deletePost(db(), userId, other)
    expect(await db().select().from(mediaAssets)).toEqual([])
    expect(s3.objects.size).toBe(0)
  })

  it("takes the files of an unsent post that goes with a disconnected account, except one another post still uses", async () => {
    await ensureSandboxAccounts(db(), userId)
    const [account] = await listAccounts(db(), userId)
    const own = await ready()
    const shared = await ready("shared.png")
    const media = (ids: string[], accountIds: string[]) => ({
      body: "Hello",
      accountIds,
      media: ids.map((id) => ({ id, altText: null })),
      overrides: {},
      options: {},
    })
    const onlyThere = await createDraft(db(), userId)
    await saveDraft(db(), userId, onlyThere, media([own, shared], [account.id]))
    const nowhere = await createDraft(db(), userId)
    await saveDraft(db(), userId, nowhere, media([shared], []))

    // As on YouTube; the pretend network stands in for it.
    sandboxRules.forgetsOnDisconnect = true
    try {
      await disconnectAccount(db(), userId, account.id)
    } finally {
      delete sandboxRules.forgetsOnDisconnect
    }
    expect(await db().select({ id: mediaAssets.id }).from(mediaAssets)).toEqual([{ id: shared }])
    expect([...s3.objects.keys()]).toEqual([expect.stringContaining(shared)])
  })

  it("clears out abandoned uploads and files left on no post for a day, and nothing else", async () => {
    const orphan = await ready()
    const kept = await ready("kept.png")
    const postId = await createDraft(db(), userId)
    await saveDraft(db(), userId, postId, { body: "", accountIds: [], media: [{ id: kept, altText: null }], overrides: {}, options: {} })
    await createUpload(db(), userId, { filename: "never-sent.png", mime: "image/png", bytes: 64 })

    expect(await cleanUpMedia(db())).toBe(0)
    const tomorrow = new Date(Date.now() + 25 * 60 * 60_000)
    expect(await cleanUpMedia(db(), tomorrow)).toBe(2)
    const left = await db().select({ id: mediaAssets.id }).from(mediaAssets)
    expect(left).toEqual([{ id: kept }])
    expect(await db().select().from(mediaAssets).where(eq(mediaAssets.id, orphan))).toEqual([])
    expect(s3.objects.size).toBe(1)
  })
})
