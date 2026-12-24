import "server-only"

import {
  ConnectError,
  FatalError,
  ReauthError,
  RetryableError,
  UnknownOutcomeError,
  type JobMedia,
  type NetworkAdapter,
  type PublishJob,
  type PublishResult,
  type Destination,
  type SessionLink,
  type TokenSet,
} from "@/lib/publish/types"

/* WeBuddhist Studio, through its backend's API (docs/webuddhist-studio-
   integration.md has the whole story and the team's answers).

   Connecting: the creator's fresh Firebase ID token is traded for the
   Studio's own access and refresh tokens, the same way the Studio's own
   front end signs in. That happens as they sign in to the studio
   (lib/publish/session-connect.ts), so the spaces the author may post to
   can be listed without asking them anything more; each one they choose
   becomes a connected account holding the same tokens. The access token
   lasts two days and is renewed with the refresh token, which the Studio
   never renews itself: every sign-in to the studio repeats the exchange,
   so an active creator never has to connect again.

   Posting: text and pictures make a post (each picture uploaded first,
   then one request creates the post). One video makes a reel: the Studio
   hands out an address in its storage, the file is sent there, and the
   Studio is told to process it; the worker then asks how that is going.
   Creating a post or a reel is one request that cannot safely be repeated,
   so a request that breaks off there is an unknown outcome. */

const STUDIO_SITE = "https://studio.webuddhist.com"
const NAME = "WeBuddhist Studio"

const api = () => (process.env.STUDIO_API_URL ?? "").replace(/\/+$/, "")
const v1 = (path: string) => `${api()}/api/v1${path}`
const v2 = (path: string) => `${api()}/api/v2${path}`

/** The Studio's refresh token lasts this long and is not renewed. */
const REFRESH_TOKEN_DAYS = 30
/** The Studio's access token lasts this long; its own `exp` is read where it can be. */
const ACCESS_TOKEN_DAYS = 2
/** A page of spaces: the most the list route gives at once. */
const PAGE = 100
/** How long the exchange may take while the creator waits to be signed in. */
const SIGN_IN_TIMEOUT_MS = 6_000
/** How long a page of spaces may take: the accounts page waits on it. */
const LIST_TIMEOUT_MS = 8_000
/** The roles that may post in a space. */
const CAN_POST = ["OWNER", "ADMIN", "AUTHOR"]

type Call = {
  method?: "GET" | "POST" | "PUT"
  token?: string
  json?: unknown
  form?: FormData
  timeoutMs?: number
  /** The one request that creates the post: if it breaks off, nobody knows whether the post exists. */
  createsPost?: boolean
  /** Statuses that count as an answer rather than a refusal. */
  accept?: number[]
}

type Detail = { detail?: string | { code?: string; message?: string } }

/** What the Studio said about a refusal: its code and its words. */
function saidBy(body: Detail, status: number) {
  const detail = body.detail
  if (typeof detail === "string") return { code: "", message: detail }
  return { code: detail?.code ?? "", message: detail?.message ?? `HTTP ${status}` }
}

async function request(url: string, call: Call = {}): Promise<Response> {
  const headers: Record<string, string> = {}
  if (call.token) headers.Authorization = `Bearer ${call.token}`
  if (call.json !== undefined) headers["Content-Type"] = "application/json"
  let response: Response
  try {
    response = await fetch(url, {
      method: call.method ?? (call.json !== undefined || call.form ? "POST" : "GET"),
      headers,
      body: call.form ?? (call.json !== undefined ? JSON.stringify(call.json) : undefined),
      signal: AbortSignal.timeout(call.timeoutMs ?? 30_000),
    })
  } catch (cause) {
    const message = `Could not reach ${NAME} (${cause instanceof Error ? cause.message : String(cause)}).`
    throw call.createsPost ? new UnknownOutcomeError(message) : new RetryableError(message, { code: "network" })
  }
  if (response.ok || call.accept?.includes(response.status)) return response

  const { code, message } = saidBy((await response.json().catch(() => ({}))) as Detail, response.status)
  if (response.status === 401) throw new ReauthError(`${NAME} no longer accepts this account's sign-in (${message}).`)
  if (response.status === 429) throw new RetryableError(`${NAME} is limiting how fast the studio can post.`, { code: "rate_limited" })
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    throw new RetryableError(`${NAME} is not answering just now (${response.status}).`, { code: "unavailable" })
  }
  if (response.status >= 500 && call.createsPost) throw new UnknownOutcomeError(`${NAME} failed while taking the post (${message}).`)
  if (response.status >= 500) throw new RetryableError(`${NAME} had an error (${message}).`, { code: "server_error" })
  const refusal = new FatalError(`${NAME} refused: ${message}`, { code: code || "rejected" })
  refusal.report = { status: response.status, ...(code ? { code } : {}) }
  throw refusal
}

/** A JSON answer. */
async function call<T>(url: string, options: Call = {}): Promise<T> {
  return (await request(url, options)).json() as Promise<T>
}

/** When a token the Studio signed runs out, read from the token itself. */
function expiryOf(jwt: string, fallbackDays: number): Date {
  try {
    const payload = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8")) as { exp?: number }
    if (typeof payload.exp === "number") return new Date(payload.exp * 1000)
  } catch {
    // Not a JWT after all: the Studio's defaults will do.
  }
  return new Date(Date.now() + fallbackDays * 24 * 60 * 60_000)
}

/* ---- Connecting ---- */

type Exchange = {
  author_id: string
  status?: string
  auth: { access_token: string; refresh_token: string; token_type: string } | null
}

type Group = {
  id: string
  slug?: string | null
  avatar_url?: string | null
  metadata?: { title?: string | null; language?: string | null }[]
  my_role?: string | null
}

type Groups = { groups?: Group[]; total?: number }

/** The name of a space: the English one if it has one, else the first it gives, else its slug. */
function titleOf(group: Group) {
  const titles = (group.metadata ?? []).filter((entry) => entry.title?.trim())
  const english = titles.find((entry) => entry.language?.toLowerCase().startsWith("en"))
  return (english ?? titles[0])?.title?.trim() || group.slug || "A space"
}

/** The two names the Studio needs to make an account: the first word and the rest. */
function splitName(name: string | null): { first_name: string; last_name: string } | null {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean)
  if (words.length < 2) return null
  return { first_name: words[0], last_name: words.slice(1).join(" ") }
}

/* The sign-in. With no `person` (the studio's own sign-in, where nobody
   has asked for a Studio account) one is never made: a person the Studio
   does not know is turned away as "no_account", the same as one whose
   name the studio cannot split in two. */
async function exchange(idToken: string, person: { email: string; name: string | null } | null): Promise<SessionLink> {
  const url = v1("/cms/auth/firebase/exchange")
  const accept = [422]
  // At sign-in the creator is waiting on this, so it gets less time.
  const timeoutMs = person ? undefined : SIGN_IN_TIMEOUT_MS
  let response = await request(url, { json: { firebase_token: idToken }, accept, timeoutMs }).catch(rethrowAsConnect)
  if (response.status === 422) {
    // No Studio account yet, and the Studio wants a first and a last name to make one.
    const names = person ? splitName(person.name) : null
    if (!names) {
      throw new ConnectError(
        "You have no WeBuddhist Studio account yet, and the studio does not know your full name to make one. Sign in to the Studio once, then connect again.",
        "no_account",
      )
    }
    response = await request(url, { json: { firebase_token: idToken, ...names } }).catch(rethrowAsConnect)
  }
  const answer = (await response.json()) as Exchange
  if (!answer.auth?.access_token || !answer.auth.refresh_token) {
    throw new ConnectError("Your WeBuddhist Studio account is not active, so nothing can be posted to it from here.", "inactive")
  }
  const tokens: TokenSet = {
    accessToken: answer.auth.access_token,
    refreshToken: answer.auth.refresh_token,
    accessTokenExpiresAt: expiryOf(answer.auth.access_token, ACCESS_TOKEN_DAYS),
    refreshTokenExpiresAt: expiryOf(answer.auth.refresh_token, REFRESH_TOKEN_DAYS),
  }
  return { tokens, meta: { authorId: answer.author_id } }
}

/** The spaces the author may post in now. A space is by invitation, so a
    new author has none until an admin of one adds them. */
async function destinations(accessToken: string): Promise<Destination[]> {
  return (await listSpaces(accessToken))
    .filter((group) => CAN_POST.includes(group.my_role ?? ""))
    .map((group) => ({
      externalId: group.id,
      handle: group.slug ?? null,
      displayName: titleOf(group),
      avatarUrl: group.avatar_url ?? null,
      profileUrl: `${STUDIO_SITE}/spaces/${group.id}`,
    }))
}

/** Every space the author belongs to, page by page. */
async function listSpaces(token: string): Promise<Group[]> {
  const groups: Group[] = []
  for (let skip = 0; ; skip += PAGE) {
    const page = await call<Groups>(v1(`/cms/author/groups?skip=${skip}&limit=${PAGE}`), { token, timeoutMs: LIST_TIMEOUT_MS })
    groups.push(...(page.groups ?? []))
    if ((page.groups ?? []).length < PAGE || groups.length >= (page.total ?? 0)) return groups
  }
}

/** While connecting, a refusal the creator should read; a passing failure stays what it is. */
function rethrowAsConnect(error: unknown): never {
  if (error instanceof FatalError || error instanceof ReauthError) {
    throw new ConnectError(`${NAME} did not complete the sign-in. Try connecting again.`)
  }
  throw error
}

async function refresh({ refreshToken }: { refreshToken: string }): Promise<TokenSet> {
  const answer = await call<{ access_token: string }>(v1("/cms/auth/refresh-token"), { json: { token: refreshToken } })
  return {
    accessToken: answer.access_token,
    // The Studio keeps the same refresh token; getFreshAccessToken keeps the stored one.
    refreshToken: null,
    accessTokenExpiresAt: expiryOf(answer.access_token, ACCESS_TOKEN_DAYS),
    refreshTokenExpiresAt: null,
  }
}

/* ---- Posting ---- */

function need(token: string | null): string {
  if (!token) throw new ReauthError(`This ${NAME} space has no sign-in stored.`)
  return token
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
}

/** A file name with the ending the Studio checks for, whatever the creator's file was called. */
const filenameFor = (media: JobMedia) => `${media.id}${EXTENSIONS[media.mime] ?? ""}`

/** Uploads one picture; the Studio answers with the key the post names it by. */
async function uploadImage(token: string, image: JobMedia): Promise<string> {
  const form = new FormData()
  form.append("file", new Blob([(await image.read()) as BlobPart], { type: image.mime }), filenameFor(image))
  const { key } = await call<{ key: string }>(v1("/cms/media/upload"), { token, form, timeoutMs: 2 * 60_000 })
  if (!key) throw new RetryableError(`${NAME} took a picture but did not name it.`, { code: "no_key" })
  return key
}

type Post = { id: string }

async function publishPost(job: PublishJob, token: string, space: string, images: JobMedia[]): Promise<PublishResult> {
  const media = []
  for (const [index, image] of images.entries()) {
    media.push({
      media_type: "IMAGE",
      media_key: await uploadImage(token, image),
      ...(image.width && image.height ? { width: image.width, height: image.height } : {}),
      display_order: index,
    })
    await job.heartbeat()
  }
  const caption = job.body.trim()
  const post = await call<Post>(v1(`/cms/author/groups/${space}/posts`), {
    token,
    createsPost: true,
    json: { ...(caption ? { caption } : {}), status: "PUBLISHED", media, links: [] },
  })
  if (!post.id) throw new UnknownOutcomeError(`${NAME} accepted the post but did not say which one it was.`)
  return { status: "published", externalPostId: post.id, externalUrl: `${STUDIO_SITE}/spaces/${space}` }
}

type UploadTarget = { upload_id: string; url: string; fields: Record<string, string> }
type Reel = {
  id: string
  processing_status?: "UPLOADING" | "PROCESSING" | "READY" | "FAILED" | null
  processing_error?: { code?: string; message?: string } | null
}
type Handle = { postId: string; space: string }

/** How often to ask about a reel that is being processed. */
const CHECK_EVERY_MS = 30_000

async function publishReel(job: PublishJob, token: string, space: string, video: JobMedia): Promise<PublishResult> {
  // 1. Ask for a place in the Studio's storage for this one file.
  const { uploads } = await call<{ uploads: UploadTarget[] }>(v2("/media/uploads/reels"), {
    token,
    json: { space_id: space, files: [{ kind: "video", filename: filenameFor(video), content_type: video.mime, size_bytes: video.bytes }] },
  })
  const target = uploads?.[0]
  if (!target?.url || !target.upload_id) throw new RetryableError(`${NAME} did not say where to send the video.`, { code: "no_target" })

  // 2. Send the file there: every field the Studio gave, then the file last, and no token.
  const form = new FormData()
  for (const [name, value] of Object.entries(target.fields ?? {})) form.append(name, value)
  form.append("file", new Blob([(await video.read()) as BlobPart], { type: video.mime }), filenameFor(video))
  await job.heartbeat()
  let stored: Response
  try {
    stored = await fetch(target.url, { method: "POST", body: form, signal: AbortSignal.timeout(20 * 60_000) })
  } catch (cause) {
    throw new RetryableError(`Could not send the video to ${NAME}'s storage (${cause instanceof Error ? cause.message : String(cause)}).`, {
      code: "network",
    })
  }
  if (!stored.ok) {
    if (stored.status >= 500) throw new RetryableError(`${NAME}'s storage had an error (${stored.status}).`, { code: "server_error" })
    throw new FatalError(`${NAME}'s storage refused the video (${stored.status}).`, { code: "upload_refused" })
  }
  await job.heartbeat()

  // 3. Tell the Studio the file is there. 409 means it has not seen it yet.
  const done = await request(v2(`/media/uploads/${target.upload_id}/completion`), { method: "PUT", token, accept: [409] })
  if (done.status === 409) throw new RetryableError(`${NAME} has not seen the video yet.`, { code: "upload_pending", retryAfterMs: 15_000 })

  // 4. Make the reel. One request; it is the one that cannot be repeated.
  const caption = job.body.trim()
  const language = typeof job.options.language === "string" && job.options.language ? job.options.language.toUpperCase() : "EN"
  const reel = await call<Reel>(v2("/posts"), {
    token,
    createsPost: true,
    json: { space_id: space, format: "REEL", ...(caption ? { caption } : {}), language, media: [{ upload_id: target.upload_id }] },
  })
  if (!reel.id) throw new UnknownOutcomeError(`${NAME} accepted the video but did not say which reel it made.`)
  return { status: "processing", handle: { postId: reel.id, space } satisfies Handle, checkAfterMs: CHECK_EVERY_MS }
}

async function publish(job: PublishJob): Promise<PublishResult> {
  const token = need(job.account.accessToken)
  const space = job.account.externalId
  const video = job.media.find((item) => item.kind === "video")
  if (video) return publishReel(job, token, space, video)
  return publishPost(
    job,
    token,
    space,
    job.media.filter((item) => item.kind === "image"),
  )
}

/** How the Studio is getting on with a reel. Safe to ask as often as needed. */
async function checkStatus(job: PublishJob, handle: unknown): Promise<PublishResult> {
  const token = need(job.account.accessToken)
  const { postId, space } = (handle ?? {}) as Partial<Handle>
  if (!postId || !space) throw new FatalError("The reel this post was making is no longer known.", { code: "missing" })
  const reel = await call<Reel>(v2(`/posts/${postId}?view=manage`), { token })
  if (reel.processing_status === "FAILED") {
    const why = reel.processing_error?.message ?? "the Studio could not process the video"
    const failure = new FatalError(`${NAME} could not make the reel: ${why}`, { code: reel.processing_error?.code || "processing_failed" })
    failure.report = { ...(reel.processing_error?.code ? { code: reel.processing_error.code } : {}), postId }
    throw failure
  }
  if (reel.processing_status === "READY") {
    return { status: "published", externalPostId: postId, externalUrl: `${STUDIO_SITE}/spaces/${space}` }
  }
  return { status: "processing", handle: { postId, space } satisfies Handle, checkAfterMs: CHECK_EVERY_MS }
}

export const studioAdapter: NetworkAdapter = {
  id: "studio",
  isConfigured: () => !!api(),
  connect: { kind: "session", exchange, destinations },
  refresh,
  publish,
  checkStatus,
}
