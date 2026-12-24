import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { studioAdapter } from "@/lib/publish/networks/studio/adapter"
import { ConnectError, FatalError, ReauthError, RetryableError, UnknownOutcomeError } from "@/lib/publish/types"
import { fakeJwt, job, json, memoryMedia, stubFetch } from "@/tests/http"

const API = "https://api.studio.example"

beforeEach(() => vi.stubEnv("STUDIO_API_URL", `${API}/`))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const session = () => {
  if (studioAdapter.connect.kind !== "session") throw new Error("expected a session connect")
  return studioAdapter.connect
}
const exchange = (
  idToken: string,
  person: { email: string; name: string | null } | null = { email: "tenzin@example.com", name: "Tenzin Delek" },
) => session().exchange(idToken, person)

const auth = {
  access_token: fakeJwt(new Date("2030-01-03T00:00:00Z")),
  refresh_token: fakeJwt(new Date("2030-01-31T00:00:00Z")),
  token_type: "bearer",
}
const space = (id: string, title: string, my_role: string | null) => ({
  id,
  slug: title.toLowerCase().replace(/\s/g, "-"),
  avatar_url: null,
  metadata: [
    { title: `${title} (bo)`, language: "bo" },
    { title, language: "en" },
  ],
  my_role,
})

describe("connecting WeBuddhist Studio", () => {
  it("is configured by the API's address alone, with or without a slash", () => {
    expect(studioAdapter.isConfigured()).toBe(true)
    vi.stubEnv("STUDIO_API_URL", "")
    expect(studioAdapter.isConfigured()).toBe(false)
  })

  it("trades the sign-in for the Studio's own tokens", async () => {
    const seen = stubFetch([["firebase/exchange", json({ author_id: "author-1", status: "ACTIVE", auth })]])
    const link = await exchange("id-token")
    expect(seen).toHaveLength(1)
    expect(seen[0].url.toString()).toBe(`${API}/api/v1/cms/auth/firebase/exchange`)
    expect(seen[0].body).toEqual({ firebase_token: "id-token" })
    expect(seen[0].headers.has("x-application")).toBe(false)
    expect(link.meta).toEqual({ authorId: "author-1" })
    expect(link.tokens.accessToken).toBe(auth.access_token)
    expect(link.tokens.refreshToken).toBe(auth.refresh_token)
    expect(link.tokens.accessTokenExpiresAt).toEqual(new Date("2030-01-03T00:00:00Z"))
    expect(link.tokens.refreshTokenExpiresAt).toEqual(new Date("2030-01-31T00:00:00Z"))
  })

  it("lists the spaces the author may post in, English names first", async () => {
    const seen = stubFetch([
      [
        "author/groups",
        json({
          groups: [space("s1", "Morning Practice", "OWNER"), space("s2", "Reading Group", "VIEWER"), space("s3", "Teachings", "AUTHOR")],
          total: 3,
        }),
      ],
    ])
    const places = await session().destinations("access")
    expect(seen[0].headers.get("authorization")).toBe("Bearer access")
    expect(places.map((place) => [place.externalId, place.displayName])).toEqual([
      ["s1", "Morning Practice"],
      ["s3", "Teachings"],
    ])
    expect(places[0].profileUrl).toBe("https://studio.webuddhist.com/spaces/s1")
  })

  it("pages through every space", async () => {
    const many = Array.from({ length: 100 }, (_, index) => space(`s${index}`, `Space ${index}`, "ADMIN"))
    const seen = stubFetch([
      ["skip=0", json({ groups: many, total: 101 })],
      ["skip=100", json({ groups: [space("last", "The Last", "OWNER")], total: 101 })],
    ])
    expect(await session().destinations("access")).toHaveLength(101)
    expect(seen.map((request) => request.url.searchParams.get("limit"))).toEqual(["100", "100"])
  })

  it("has no space to offer an author who is in none, or only reads in theirs", async () => {
    stubFetch([["author/groups", json({ groups: [space("s2", "Reading Group", "VIEWER")], total: 1 })]])
    expect(await session().destinations("access")).toEqual([])
  })

  it("sends the creator's name, split in two, when the Studio has no account for them yet", async () => {
    const seen = stubFetch([
      [
        "firebase/exchange",
        (request) =>
          request.body && typeof request.body === "object" && "first_name" in request.body
            ? json({ author_id: "new", auth })
            : json({ detail: "names" }, { status: 422 }),
      ],
    ])
    await exchange("id-token", { email: "tenzin@example.com", name: "Tenzin Delek Lama" })
    expect(seen[1].body).toEqual({ firebase_token: "id-token", first_name: "Tenzin", last_name: "Delek Lama" })
  })

  it("says so when it has no two names to make an account with", async () => {
    stubFetch([["firebase/exchange", json({ detail: "names" }, { status: 422 })]])
    await expect(exchange("id-token", { email: "tenzin@example.com", name: "Tenzin" })).rejects.toMatchObject({ code: "no_account" })
  })

  it("makes no account for someone who has only signed in to the studio", async () => {
    const seen = stubFetch([["firebase/exchange", json({ detail: "names" }, { status: 422 })]])
    await expect(exchange("id-token", null)).rejects.toMatchObject({ code: "no_account" })
    expect(seen).toHaveLength(1)
    expect(seen[0].body).toEqual({ firebase_token: "id-token" })
  })

  it("stores nothing for an author the Studio has but will not sign in", async () => {
    stubFetch([["firebase/exchange", json({ author_id: "author-1", status: "INACTIVE", auth: null })]])
    await expect(exchange("id-token")).rejects.toMatchObject({ code: "inactive" })
  })

  it("turns a refusal into words for the creator, and leaves a passing failure alone", async () => {
    stubFetch([["firebase/exchange", json({ detail: { code: "invalid_token", message: "bad" } }, { status: 400 })]])
    await expect(exchange("id-token")).rejects.toThrow(ConnectError)
    stubFetch([["firebase/exchange", json({ detail: "down" }, { status: 503 })]])
    await expect(exchange("id-token")).rejects.toThrow(RetryableError)
  })
})

describe("staying signed in", () => {
  it("renews the access token and keeps the refresh token it has", async () => {
    const access = fakeJwt(new Date("2030-02-02T00:00:00Z"))
    const seen = stubFetch([["refresh-token", json({ access_token: access, token_type: "bearer" })]])
    const tokens = await studioAdapter.refresh!({ refreshToken: "refresh", meta: {} })
    expect(seen[0].body).toEqual({ token: "refresh" })
    expect(tokens).toMatchObject({ accessToken: access, refreshToken: null, accessTokenExpiresAt: new Date("2030-02-02T00:00:00Z") })
  })

  it("knows when the sign-in is over", async () => {
    stubFetch([["refresh-token", json({ detail: "expired" }, { status: 401 })]])
    await expect(studioAdapter.refresh!({ refreshToken: "refresh", meta: {} })).rejects.toThrow(ReauthError)
  })
})

const account = { externalId: "space-1", meta: { authorId: "author-1" } }

describe("posting to a space", () => {
  it("makes a post of text alone", async () => {
    const seen = stubFetch([["groups/space-1/posts", json({ id: "post-1" }, { status: 201 })]])
    const result = await studioAdapter.publish(job({ body: "May all beings be well.", account }))
    expect(result).toEqual({ status: "published", externalPostId: "post-1", externalUrl: "https://studio.webuddhist.com/spaces/space-1" })
    expect(seen[0].body).toEqual({ caption: "May all beings be well.", status: "PUBLISHED", media: [], links: [] })
    expect(seen[0].headers.get("authorization")).toBe("Bearer access")
  })

  it("uploads each picture first and names it in the post by the key the Studio gave", async () => {
    let uploads = 0
    const seen = stubFetch([
      ["media/upload", () => json({ key: `key-${++uploads}`, path: "x" })],
      ["groups/space-1/posts", json({ id: "post-2" }, { status: 201 })],
    ])
    const one = memoryMedia(new Uint8Array([1, 2, 3]), { id: "a", filename: "sunrise", width: 1080, height: 1350 })
    const two = memoryMedia(new Uint8Array([4]), { id: "b", mime: "image/webp", width: null, height: null })
    const result = await studioAdapter.publish(job({ body: "", media: [one, two], account }))
    expect(result).toMatchObject({ status: "published", externalPostId: "post-2" })
    const form = seen[0].body as FormData
    const file = form.get("file") as File
    expect(file.name).toBe("a.png")
    expect(file.type).toBe("image/png")
    expect(seen[2].body).toEqual({
      status: "PUBLISHED",
      media: [
        { media_type: "IMAGE", media_key: "key-1", width: 1080, height: 1350, display_order: 0 },
        { media_type: "IMAGE", media_key: "key-2", display_order: 1 },
      ],
      links: [],
    })
  })

  it("never guesses when the request that makes the post breaks off", async () => {
    stubFetch([["groups/space-1/posts", json({ detail: "boom" }, { status: 500 })]])
    await expect(studioAdapter.publish(job({ body: "Hello", account }))).rejects.toThrow(UnknownOutcomeError)
  })

  it("reads a refusal's code and words", async () => {
    stubFetch([["groups/space-1/posts", json({ detail: { code: "not_a_member", message: "You left this space." } }, { status: 403 })]])
    await expect(studioAdapter.publish(job({ body: "Hello", account }))).rejects.toMatchObject({
      name: "FatalError",
      code: "not_a_member",
      message: expect.stringContaining("You left this space."),
    })
  })
})

describe("posting a reel", () => {
  const video = memoryMedia(new Uint8Array([9, 9, 9, 9]), {
    id: "v",
    kind: "video",
    mime: "video/mp4",
    filename: "clip.mp4",
    width: 1080,
    height: 1920,
    durationMs: 20_000,
  })

  it("asks for a place in storage, sends the file there with the fields first, then makes the reel", async () => {
    const seen = stubFetch([
      [
        "media/uploads/reels",
        json({ uploads: [{ upload_id: "up-1", kind: "video", url: "https://bucket.example/", fields: { key: "k", policy: "p" } }] }),
      ],
      ["POST https://bucket.example/", new Response(null, { status: 204 })],
      ["uploads/up-1/completion", new Response(null, { status: 204 })],
      ["api/v2/posts", json({ id: "reel-1", processing_status: "UPLOADING" }, { status: 201 })],
    ])
    const result = await studioAdapter.publish(job({ body: "A short teaching", options: { language: "bo" }, media: [video], account }))
    expect(result).toEqual({ status: "processing", handle: { postId: "reel-1", space: "space-1" }, checkAfterMs: 30_000 })
    expect(seen[0].body).toEqual({
      space_id: "space-1",
      files: [{ kind: "video", filename: "v.mp4", content_type: "video/mp4", size_bytes: 4 }],
    })
    // The storage gets the fields, the file last, and no token.
    const form = seen[1].body as FormData
    expect([...form.keys()]).toEqual(["key", "policy", "file"])
    expect(seen[1].headers.has("authorization")).toBe(false)
    expect(seen[2].method).toBe("PUT")
    expect(seen[3].body).toEqual({
      space_id: "space-1",
      format: "REEL",
      caption: "A short teaching",
      language: "BO",
      media: [{ upload_id: "up-1" }],
    })
  })

  it("waits when the Studio has not seen the file yet", async () => {
    stubFetch([
      ["media/uploads/reels", json({ uploads: [{ upload_id: "up-1", kind: "video", url: "https://bucket.example/", fields: {} }] })],
      ["POST https://bucket.example/", new Response(null, { status: 204 })],
      ["uploads/up-1/completion", json({ detail: { code: "upload_missing", message: "not yet" } }, { status: 409 })],
    ])
    await expect(studioAdapter.publish(job({ media: [video], account }))).rejects.toMatchObject({
      name: "RetryableError",
      code: "upload_pending",
    })
  })

  it("reports how the Studio is getting on, and why it gave up", async () => {
    const handle = { postId: "reel-1", space: "space-1" }
    stubFetch([["posts/reel-1?view=manage", json({ id: "reel-1", processing_status: "PROCESSING" })]])
    expect(await studioAdapter.checkStatus(job({ account }), handle)).toEqual({ status: "processing", handle, checkAfterMs: 30_000 })

    stubFetch([["posts/reel-1?view=manage", json({ id: "reel-1", processing_status: "READY" })]])
    expect(await studioAdapter.checkStatus(job({ account }), handle)).toEqual({
      status: "published",
      externalPostId: "reel-1",
      externalUrl: "https://studio.webuddhist.com/spaces/space-1",
    })

    stubFetch([
      [
        "posts/reel-1?view=manage",
        json({
          id: "reel-1",
          processing_status: "FAILED",
          processing_error: { code: "not_vertical", message: "The video is wider than it is tall." },
        }),
      ],
    ])
    await expect(studioAdapter.checkStatus(job({ account }), handle)).rejects.toMatchObject({
      name: "FatalError",
      code: "not_vertical",
      message: expect.stringContaining("wider than it is tall"),
    })
    await expect(studioAdapter.checkStatus(job({ account }), handle)).rejects.toThrow(FatalError)
  })
})
