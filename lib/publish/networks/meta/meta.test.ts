import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { facebookAdapter } from "@/lib/publish/networks/facebook/adapter"
import { facebookRules } from "@/lib/publish/networks/facebook/rules"
import { instagramAdapter } from "@/lib/publish/networks/instagram/adapter"
import { instagramRules } from "@/lib/publish/networks/instagram/rules"
import { graph } from "@/lib/publish/networks/meta/graph"
import { threadsAdapter } from "@/lib/publish/networks/threads/adapter"
import { threadsRules } from "@/lib/publish/networks/threads/rules"
import { ConnectError, FatalError, ReauthError, RetryableError, UnknownOutcomeError, type NetworkAdapter } from "@/lib/publish/types"
import { job, json, memoryMedia, stubFetch } from "@/tests/http"

beforeEach(() => {
  for (const name of ["FACEBOOK", "THREADS"]) {
    process.env[`${name}_APP_ID`] = `${name.toLowerCase()}-app`
    process.env[`${name}_APP_SECRET`] = `${name.toLowerCase()}-secret`
  }
  process.env.INSTAGRAM_CONFIG_ID = "config-1"
})
afterEach(() => vi.unstubAllGlobals())

const oauth = (adapter: NetworkAdapter) => {
  if (adapter.connect.kind !== "oauth") throw new Error("expected oauth")
  return adapter.connect
}
const start = { state: "s", codeChallenge: "c", redirectUri: "https://studio.example/cb" }
const finish = { code: "code", codeVerifier: "v", redirectUri: "https://studio.example/cb" }
/** What a POST was sent, as an object. */
const sent = (request: { body: unknown }) => Object.fromEntries(request.body as URLSearchParams)
const image = (over = {}) =>
  memoryMedia(new Uint8Array(3), { mime: "image/jpeg", pullUrl: async () => "https://files.example/a.jpg", ...over })
const video = memoryMedia(new Uint8Array(3), { kind: "video", mime: "video/mp4", pullUrl: async () => "https://files.example/v.mp4" })
const account = { externalId: "178", accessToken: "token" }

describe("reading Meta's errors", () => {
  const failing = (body: object, status = 400) => stubFetch([["graph", json({ error: body }, { status })]])
  const call = (createsPost = false) => graph("Instagram", "https://graph.example/x", { method: "POST", createsPost })

  it("knows a dead sign-in, a rate limit, a daily limit and a refusal apart", async () => {
    failing({ code: 190, message: "Error validating access token" })
    await expect(call()).rejects.toThrow(ReauthError)
    vi.unstubAllGlobals()
    failing({ code: 80002, message: "rate" })
    await expect(call()).rejects.toThrow(RetryableError)
    vi.unstubAllGlobals()
    failing({ code: 9, error_subcode: 2207042, message: "limit" })
    await expect(call()).rejects.toThrow(/limit on posts in 24 hours/)
    vi.unstubAllGlobals()
    failing({ code: 200, message: "Permissions error" }, 403)
    await expect(call()).rejects.toThrow(/Connect the account again/)
    vi.unstubAllGlobals()
    failing({ code: 36004, message: "The caption was too long" })
    await expect(call()).rejects.toThrow(FatalError)
  })

  it("will not guess when the request that makes a post breaks off", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("socket hang up")))
    await expect(call(true)).rejects.toThrow(UnknownOutcomeError)
    await expect(call(false)).rejects.toThrow(RetryableError)
    vi.unstubAllGlobals()
    failing({ code: 2, message: "temporary", is_transient: true }, 500)
    await expect(call(true)).rejects.toThrow(UnknownOutcomeError)
  })

  it("keeps Meta's own codes and trace id with the error, whatever kind it is", async () => {
    failing(
      { code: 2, type: "OAuthException", message: "An unexpected error has occurred.", is_transient: true, fbtrace_id: "AbC123" },
      500,
    )
    await expect(call(true)).rejects.toMatchObject({
      name: "UnknownOutcomeError",
      report: { status: 500, code: 2, type: "OAuthException", transient: true, trace: "AbC123" },
    })
    vi.unstubAllGlobals()
    failing({ code: 100, error_subcode: 33, message: "Unsupported request" })
    await expect(call()).rejects.toMatchObject({ name: "FatalError", report: { status: 400, code: 100, subcode: 33 } })
    vi.unstubAllGlobals()
    // A gateway's error page: no JSON, so only the status and the header.
    stubFetch([["graph", new Response("<html>Bad Gateway</html>", { status: 502, headers: { "x-fb-trace-id": "HdR456" } })]])
    await expect(call(true)).rejects.toMatchObject({ name: "UnknownOutcomeError", report: { status: 502, trace: "HdR456" } })
  })
})

describe("Instagram", () => {
  it("signs in through the Meta app's configuration, and connects each account that was shared", async () => {
    const url = new URL(oauth(instagramAdapter).authorizeUrl(start))
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/v27.0/dialog/oauth")
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "facebook-app",
      redirect_uri: "https://studio.example/cb",
      response_type: "code",
      override_default_response_type: "true",
      config_id: "config-1",
      state: "s",
    })

    const seen = stubFetch([
      ["oauth/access_token", json({ access_token: "business-token", token_type: "bearer" })],
      [
        "me/assigned_instagram_accounts",
        json({
          data: [
            { id: "17841400000000000", username: "dharma.daily" },
            { id: "17841400000000001", username: "second" },
          ],
        }),
      ],
      ["/17841400000000000", json({ username: "dharma.daily", name: "Dharma Daily", profile_picture_url: "https://cdn.example/p.jpg" })],
      ["/17841400000000001", json({ error: { code: 100, message: "no" } }, { status: 400 })],
    ])
    const connected = await oauth(instagramAdapter).exchange(finish)
    expect(seen[0].url.origin).toBe("https://graph.facebook.com")
    expect(Object.fromEntries(seen[0].url.searchParams)).toEqual({
      client_id: "facebook-app",
      client_secret: "facebook-secret",
      redirect_uri: "https://studio.example/cb",
      code: "code",
    })
    expect(connected[0]).toMatchObject({
      externalId: "17841400000000000",
      handle: "dharma.daily",
      displayName: "Dharma Daily",
      avatarUrl: "https://cdn.example/p.jpg",
      profileUrl: "https://www.instagram.com/dharma.daily/",
    })
    // The token does not run out, and there is nothing to renew it with.
    expect(connected[0].tokens).toMatchObject({ accessToken: "business-token", refreshToken: null, accessTokenExpiresAt: null })
    // An account whose name could not be read is connected all the same, under its handle.
    expect(connected[1]).toMatchObject({ externalId: "17841400000000001", handle: "second", displayName: "second" })
    expect(instagramAdapter.refresh).toBeUndefined()
  })

  it("says so when no account was shared, or when the sign-in is refused", async () => {
    stubFetch([
      ["oauth/access_token", json({ access_token: "business-token" })],
      ["me/assigned_instagram_accounts", json({ data: [] })],
    ])
    await expect(oauth(instagramAdapter).exchange(finish)).rejects.toMatchObject({ name: "ConnectError", code: "no_instagram" })
    vi.unstubAllGlobals()
    stubFetch([["oauth/access_token", json({ error: { code: 100, message: "This authorization code has been used." } }, { status: 400 })]])
    await expect(oauth(instagramAdapter).exchange(finish)).rejects.toThrow(ConnectError)
  })

  it("is offered only when the Meta app's keys and the configuration are all set", () => {
    expect(instagramAdapter.isConfigured()).toBe(true)
    delete process.env.INSTAGRAM_CONFIG_ID
    expect(instagramAdapter.isConfigured()).toBe(false)
  })

  it("makes a container for one image, a carousel, or a Reel, and waits", async () => {
    let n = 0
    const seen = stubFetch([["/178/media", () => json({ id: `c${++n}` })]])
    expect(await instagramAdapter.publish(job({ body: "A caption", media: [image({ altText: "A lamp" })], account }))).toEqual({
      status: "processing",
      handle: { containerId: "c1" },
      checkAfterMs: 3_000,
    })
    expect(sent(seen[0])).toEqual({
      image_url: "https://files.example/a.jpg",
      caption: "A caption",
      alt_text: "A lamp",
      access_token: "token",
    })

    await instagramAdapter.publish(job({ body: "Two", media: [image(), image({ id: "m2" })], account }))
    expect(sent(seen[1])).toMatchObject({ is_carousel_item: "true" })
    expect(sent(seen[1]).caption).toBeUndefined()
    expect(sent(seen[3])).toMatchObject({ media_type: "CAROUSEL", children: "c2,c3", caption: "Two" })

    expect(await instagramAdapter.publish(job({ media: [video], account }))).toMatchObject({
      handle: { containerId: "c5" },
      checkAfterMs: 20_000,
    })
    expect(sent(seen[4])).toMatchObject({ media_type: "REELS", video_url: "https://files.example/v.mp4" })
    await expect(instagramAdapter.publish(job({ media: [], account }))).rejects.toThrow(/needs an image or a video/)
  })

  it("publishes the container once Instagram has it ready, and not before", async () => {
    const handle = { containerId: "c1" }
    stubFetch([["/c1", json({ status_code: "IN_PROGRESS" })]])
    expect(await instagramAdapter.checkStatus(job({ account }), handle)).toMatchObject({ status: "processing", checkAfterMs: 15_000 })

    vi.unstubAllGlobals()
    const seen = stubFetch([
      ["/c1", json({ status_code: "FINISHED" })],
      ["media_publish", json({ id: "media9" })],
      ["/media9", json({ permalink: "https://www.instagram.com/p/abc/" })],
    ])
    expect(await instagramAdapter.checkStatus(job({ account }), handle)).toEqual({
      status: "published",
      externalPostId: "media9",
      externalUrl: "https://www.instagram.com/p/abc/",
    })
    expect(sent(seen[1])).toMatchObject({ creation_id: "c1" })
    expect(seen[1].url.origin).toBe("https://graph.facebook.com")
  })

  it("does not publish twice when an earlier try had got through, and reports a container that failed", async () => {
    const seen = stubFetch([["/c1", json({ status_code: "PUBLISHED" })]])
    expect(await instagramAdapter.checkStatus(job({ account }), { containerId: "c1" })).toMatchObject({ status: "published" })
    expect(seen).toHaveLength(1)
    vi.unstubAllGlobals()
    stubFetch([["/c1", json({ status_code: "ERROR" })]])
    await expect(instagramAdapter.checkStatus(job({ account }), { containerId: "c1" })).rejects.toThrow(/could not process the files/)
  })

  it("accepts only what Instagram does", () => {
    const check = (over: object) => instagramRules.validate({ body: "Hi", media: [], options: {}, ...over }).map((issue) => issue.code)
    const jpeg = { kind: "image" as const, mime: "image/jpeg", bytes: 1000, width: 1080, height: 1080, durationMs: null }
    expect(check({ media: [jpeg] })).toEqual([])
    expect(check({})).toContain("media_required")
    expect(check({ media: [{ ...jpeg, mime: "image/png" }] })).toContain("image_type")
    expect(check({ media: [{ ...jpeg, width: 3000, height: 1000 }] })).toContain("aspect")
    expect(check({ media: [jpeg], body: Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" ") })).toContain("hashtags")
  })
})

describe("Threads", () => {
  it("uses the threads.com addresses and falls back to the sign-in's id for the account", async () => {
    expect(oauth(threadsAdapter).authorizeUrl(start)).toContain("https://threads.com/oauth/authorize?")
    stubFetch([
      ["graph.threads.com/oauth/access_token", json({ access_token: "short", user_id: 17841 })],
      ["graph.threads.com/access_token", json({ access_token: "long", expires_in: 5_183_944 })],
      ["/me", json({ error: { code: 100, message: "bad field" } }, { status: 400 })],
    ])
    const [connected] = await oauth(threadsAdapter).exchange(finish)
    expect(connected).toMatchObject({ externalId: "17841", displayName: "Threads account" })
  })

  it("posts text in the same two steps, and files after a wait", async () => {
    const seen = stubFetch([["/178/threads", json({ id: "c1" })]])
    expect(await threadsAdapter.publish(job({ body: "Just words", account }))).toEqual({
      status: "processing",
      handle: { containerId: "c1" },
      checkAfterMs: 1_000,
    })
    expect(sent(seen[0])).toMatchObject({ media_type: "TEXT", text: "Just words" })
    expect(await threadsAdapter.publish(job({ media: [video], account }))).toMatchObject({ checkAfterMs: 30_000 })
    expect(sent(seen[1])).toMatchObject({ media_type: "VIDEO", video_url: "https://files.example/v.mp4" })

    vi.unstubAllGlobals()
    const later = stubFetch([
      ["/c1", json({ status: "FINISHED" })],
      ["threads_publish", json({ id: "t9" })],
      ["/t9", json({ permalink: "https://www.threads.com/@x/post/abc" })],
    ])
    expect(await threadsAdapter.checkStatus(job({ account }), { containerId: "c1" })).toMatchObject({
      status: "published",
      externalUrl: "https://www.threads.com/@x/post/abc",
    })
    expect(later[1].url.origin).toBe("https://graph.threads.com")
    vi.unstubAllGlobals()
    stubFetch([["/c1", json({ status: "ERROR", error_message: "FAILED_DOWNLOADING_VIDEO" })]])
    await expect(threadsAdapter.checkStatus(job({ account }), { containerId: "c1" })).rejects.toThrow(/FAILED_DOWNLOADING_VIDEO/)
  })

  it("counts an emoji as its bytes, and allows five links", () => {
    expect(threadsRules.countText("abc")).toBe(3)
    expect(threadsRules.countText("🙏")).toBe(4)
    expect(threadsRules.countText("བོད")).toBe(3)
    const links = (count: number) => Array.from({ length: count }, (_, i) => `https://example.com/${i}`).join(" ")
    const codes = (body: string) => threadsRules.validate({ body, media: [], options: {} }).map((issue) => issue.code)
    expect(codes(links(5))).toEqual([])
    expect(codes(links(6))).toContain("links")
    expect(codes("x".repeat(501))).toContain("too_long")
  })
})

describe("Facebook Pages", () => {
  it("connects each Page the person can post to, with that Page's own lasting token", async () => {
    const url = new URL(oauth(facebookAdapter).authorizeUrl(start))
    expect(url.pathname).toBe("/v27.0/dialog/oauth")
    expect(url.searchParams.get("scope")).toBe("pages_show_list,pages_read_engagement,pages_manage_posts")

    let exchanges = 0
    const seen = stubFetch([
      ["oauth/access_token", () => json({ access_token: ++exchanges === 1 ? "short" : "long" })],
      [
        "me/accounts",
        json({
          data: [
            { id: "p1", name: "Dharma Page", access_token: "page-token-1", tasks: ["CREATE_CONTENT", "MANAGE"] },
            { id: "p2", name: "Read Only", access_token: "page-token-2", tasks: ["ANALYZE"] },
          ],
        }),
      ],
    ])
    const pages = await oauth(facebookAdapter).exchange(finish)
    expect(seen[1].url.searchParams.get("fb_exchange_token")).toBe("short")
    expect(seen[2].url.searchParams.get("access_token")).toBe("long")
    expect(pages).toHaveLength(1)
    expect(pages[0]).toMatchObject({
      externalId: "p1",
      displayName: "Dharma Page",
      tokens: { accessToken: "page-token-1", refreshToken: null, accessTokenExpiresAt: null },
    })
    expect(facebookAdapter.refresh).toBeUndefined()
  })

  it("says so when no Page was shared", async () => {
    stubFetch([
      ["oauth/access_token", json({ access_token: "t" })],
      ["me/accounts", json({ data: [] })],
    ])
    await expect(oauth(facebookAdapter).exchange(finish)).rejects.toMatchObject({ name: "ConnectError", code: "no_pages" })
    await expect(oauth(facebookAdapter).exchange(finish)).rejects.toThrow(ConnectError)
  })

  it("posts text, one photo, or several photos gathered into one post", async () => {
    const page = { externalId: "p1", accessToken: "page-token" }
    let photos = 0
    const seen = stubFetch([
      ["/p1/feed", json({ id: "p1_100" })],
      ["/p1/photos", () => json({ id: `ph${++photos}`, post_id: "p1_200" })],
    ])
    expect(await facebookAdapter.publish(job({ body: "Words", account: page }))).toEqual({
      status: "published",
      externalPostId: "p1_100",
      externalUrl: "https://www.facebook.com/p1_100",
    })
    expect(sent(seen[0])).toEqual({ message: "Words", access_token: "page-token" })

    expect(await facebookAdapter.publish(job({ body: "One", media: [image()], account: page }))).toMatchObject({ externalPostId: "p1_200" })
    expect(sent(seen[1])).toMatchObject({ url: "https://files.example/a.jpg", caption: "One" })

    await facebookAdapter.publish(job({ body: "Two", media: [image(), image({ id: "m2" })], account: page }))
    expect(sent(seen[2])).toMatchObject({ published: "false" })
    expect(sent(seen[4])).toMatchObject({
      message: "Two",
      "attached_media[0]": '{"media_fbid":"ph2"}',
      "attached_media[1]": '{"media_fbid":"ph3"}',
    })
  })

  it("hands a video over and waits for Facebook to finish with it", async () => {
    const page = { externalId: "p1", accessToken: "page-token" }
    const seen = stubFetch([["/p1/videos", json({ id: "v77" })]])
    expect(await facebookAdapter.publish(job({ body: "Watch", media: [video], account: page }))).toEqual({
      status: "processing",
      handle: { videoId: "v77" },
      checkAfterMs: 20_000,
    })
    expect(sent(seen[0])).toMatchObject({ file_url: "https://files.example/v.mp4", description: "Watch" })

    vi.unstubAllGlobals()
    stubFetch([["/v77", json({ status: { video_status: "processing" } })]])
    expect(await facebookAdapter.checkStatus(job({ account: page }), { videoId: "v77" })).toMatchObject({ status: "processing" })
    vi.unstubAllGlobals()
    stubFetch([["/v77", json({ status: { video_status: "ready" }, permalink_url: "/p1/videos/v77/" })]])
    expect(await facebookAdapter.checkStatus(job({ account: page }), { videoId: "v77" })).toMatchObject({
      status: "published",
      externalUrl: "https://www.facebook.com/p1/videos/v77/",
    })
    vi.unstubAllGlobals()
    stubFetch([["/v77", json({ status: { video_status: "error" } })]])
    await expect(facebookAdapter.checkStatus(job({ account: page }), { videoId: "v77" })).rejects.toThrow(/could not process the video/)
  })

  it("takes text alone, and no WebP", () => {
    const codes = (over: object) => facebookRules.validate({ body: "Hi", media: [], options: {}, ...over }).map((issue) => issue.code)
    expect(codes({})).toEqual([])
    expect(codes({ media: [{ kind: "image", mime: "image/webp", bytes: 10, width: 1, height: 1, durationMs: null }] })).toContain(
      "image_type",
    )
  })
})
