/* The contract between the publisher and a social network. A network is
   two files under lib/publish/networks/<id>/:

   rules.ts    what the network accepts (limits, counting) and how an
               account is connected. Plain data and pure functions, safe to
               import in the browser: the composer and the server run the
               same checks.
   adapter.ts  how to sign in and post to it. Server-only.

   Adding a network is those two files and one line each in registry.ts
   and adapters.ts. Nothing else in the publisher names a network. */

/** A file attached to a post, as the rules see it. */
export type DraftMedia = {
  kind: "image" | "video"
  mime: string
  bytes: number
  width: number | null
  height: number | null
  durationMs: number | null
}

/** What a creator has written for one network, as the rules see it. */
export type DraftForNetwork = {
  body: string
  media: DraftMedia[]
  options: Record<string, unknown>
}

export type Issue = {
  /** An error stops publishing; a warning is advice. */
  level: "error" | "warning"
  code: string
  message: string
}

/** A setting a network has beyond the text (a YouTube title, who can see it). */
export type OptionField =
  | { name: string; label: string; type: "text"; maxLength: number; required: boolean; placeholder?: string }
  | { name: string; label: string; type: "select"; choices: { value: string; label: string }[]; default: string }

/** How a creator connects an account, as far as the page needs to know. */
export type ConnectInfo =
  /** A form: the creator types credentials the network issued them. */
  | {
      kind: "credentials"
      intro: string
      fields: { name: string; label: string; type: "text" | "password"; placeholder?: string; help?: string }[]
      helpUrl?: { href: string; label: string }
    }
  /** A round trip to the network's own sign-in page. */
  | { kind: "oauth"; intro: string }
  /** The studio's own sign-in, taken by the network as its own: the
      creator is signed in there as they sign in here, and chooses, from
      the places that sign-in may post to, which to connect. `home` is the
      network's own site, where someone with no place yet is given one. */
  | { kind: "session"; intro: string; home: string }

export type NetworkRules = {
  id: string
  /** As the network writes its own name. */
  name: string
  connect: ConnectInfo
  maxChars: number
  /** Whether a post can be text alone. */
  textOnly: boolean
  /** Whether a post needs text at all. */
  textRequired: boolean
  media: {
    maxImages: number
    maxVideos: number
    /** Whether images and a video can go in one post. */
    mixed: boolean
    imageMimes: string[]
    videoMimes: string[]
    maxImageBytes: number
    maxVideoBytes: number
    maxVideoSeconds: number | null
  }
  options: OptionField[]
  /** Whether disconnecting an account also forgets what the network told
      the studio about it and about the posts sent there (its name, the
      links): for a network whose rules say that must go when access is
      withdrawn (YouTube). Posts already sent stay; one not yet sent loses
      the account, and is deleted if it was going nowhere else. Elsewhere
      disconnecting only forgets the sign-in. */
  forgetsOnDisconnect?: boolean
  /** The length the network will count: some count links or emoji their own way. */
  countText(text: string): number
  validate(draft: DraftForNetwork): Issue[]
}

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000).toLocaleString("en")} MB`

/** The checks every network shares, driven by its own limits. A network's
    validate() calls this and adds whatever is peculiar to it. */
export function validateCommon(rules: Omit<NetworkRules, "validate">, draft: DraftForNetwork): Issue[] {
  const issues: Issue[] = []
  const error = (code: string, message: string) => issues.push({ level: "error", code, message })
  const { name, media } = rules
  const images = draft.media.filter((item) => item.kind === "image")
  const videos = draft.media.filter((item) => item.kind === "video")
  const hasText = draft.body.trim() !== ""

  if (!hasText && draft.media.length === 0) error("empty", `${name} needs some text or media.`)
  else if (!hasText && rules.textRequired) error("text_required", `${name} needs some text.`)
  if (draft.media.length === 0 && !rules.textOnly) {
    error("media_required", `${name} only takes posts with ${media.maxImages === 0 ? "a video" : "an image or video"}.`)
  }

  const length = rules.countText(draft.body)
  if (length > rules.maxChars) {
    error("too_long", `${name} allows ${rules.maxChars.toLocaleString("en")} characters; this is ${length.toLocaleString("en")}.`)
  }

  if (images.length > 0 && media.maxImages === 0) error("no_images", `${name} does not take images.`)
  else if (images.length > media.maxImages) error("too_many_images", `${name} allows ${media.maxImages} images in a post.`)
  if (videos.length > 0 && media.maxVideos === 0) error("no_video", `${name} does not take video.`)
  else if (videos.length > media.maxVideos) error("too_many_videos", `${name} allows ${media.maxVideos} video in a post.`)
  if (images.length > 0 && videos.length > 0 && !media.mixed) {
    error("mixed_media", `${name} cannot mix images and video in one post.`)
  }

  for (const image of images) {
    if (media.maxImages > 0 && !media.imageMimes.includes(image.mime)) {
      error("image_type", `${name} does not take ${image.mime.replace("image/", "").toUpperCase()} images.`)
    } else if (image.bytes > media.maxImageBytes) {
      error("image_size", `${name} allows images up to ${megabytes(media.maxImageBytes)}; one here is ${megabytes(image.bytes)}.`)
    }
  }
  for (const video of videos) {
    if (media.maxVideos > 0 && !media.videoMimes.includes(video.mime)) {
      error("video_type", `${name} does not take ${video.mime.replace("video/", "").toUpperCase()} video.`)
    } else if (video.bytes > media.maxVideoBytes) {
      error("video_size", `${name} allows video up to ${megabytes(media.maxVideoBytes)}; this is ${megabytes(video.bytes)}.`)
    } else if (media.maxVideoSeconds !== null && video.durationMs !== null && video.durationMs > media.maxVideoSeconds * 1000) {
      error("video_length", `${name} allows video up to ${Math.round(media.maxVideoSeconds / 60)} minutes long.`)
    }
  }

  for (const field of rules.options) {
    if (field.type !== "text") continue
    const value = typeof draft.options[field.name] === "string" ? (draft.options[field.name] as string).trim() : ""
    if (field.required && value === "") error(`option_${field.name}`, `${name} needs a ${field.label.toLowerCase()}.`)
    else if (value.length > field.maxLength) {
      error(`option_${field.name}_long`, `${name} allows ${field.maxLength} characters in the ${field.label.toLowerCase()}.`)
    }
  }
  return issues
}

/** Counts what a reader would call characters, so an emoji is one. */
export function countGraphemes(text: string) {
  return [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)].length
}

/** No media at all: the starting point for a network's `media` limits. */
export const noMedia: NetworkRules["media"] = {
  maxImages: 0,
  maxVideos: 0,
  mixed: false,
  imageMimes: [],
  videoMimes: [],
  maxImageBytes: 0,
  maxVideoBytes: 0,
  maxVideoSeconds: null,
}

/* ---- The server half: signing in and posting. Types only, so this file
   stays safe to import anywhere. ---- */

export type TokenSet = {
  accessToken: string
  refreshToken: string | null
  accessTokenExpiresAt: Date | null
  refreshTokenExpiresAt: Date | null
  scopes?: string[]
}

/** An account as the network describes it at the moment it is connected. */
export type ConnectedAccount = {
  /** The network's own id for the account (channel id, DID). */
  externalId: string
  handle: string | null
  displayName: string
  avatarUrl: string | null
  profileUrl: string | null
  /** Whatever else the adapter needs to post (a server address). */
  meta: Record<string, unknown>
  tokens: TokenSet
}

/** What a network says about an account when asked again (NetworkAdapter.recheck). */
export type AccountCheck = {
  /** The account as it is now; null when the network no longer has it. */
  account: Pick<ConnectedAccount, "handle" | "displayName" | "avatarUrl" | "profileUrl"> | null
  /** Of the posts asked about, the ids of those the network still has. */
  postIds: string[]
}

/** A file to send with a post, as handed to an adapter. */
export type JobMedia = DraftMedia & {
  id: string
  altText: string | null
  filename: string
  /** A link the network can fetch the file from, good for a couple of hours. */
  pullUrl(): Promise<string>
  /** The file's bytes, or a part of them (both ends inclusive). */
  read(range?: { start: number; end: number }): Promise<Uint8Array>
  /** The file as a stream, for sending on without holding it in memory. */
  stream(): Promise<ReadableStream<Uint8Array>>
}

/** One post going to one account, as handed to an adapter. */
export type PublishJob = {
  targetId: string
  /** The text for this network: the target's own, or the post's. */
  body: string
  options: Record<string, unknown>
  media: JobMedia[]
  /** 1 on the first try. */
  attempt: number
  account: {
    id: string
    externalId: string
    handle: string | null
    meta: Record<string, unknown>
    /** Fresh enough to use now; null for a network that needs none. */
    accessToken: string | null
  }
  /** A long step (a large upload) calls this now and then, so the worker
      knows the job is alive and does not give its target to another. */
  heartbeat(): Promise<void>
}

export type PublishResult =
  | { status: "published"; externalPostId: string; externalUrl: string | null }
  /** The network has it and is still working (video). The handle is saved
      and handed to checkStatus after `checkAfterMs`. It must be plain JSON. */
  | { status: "processing"; handle: unknown; checkAfterMs: number }

export type OAuthStart = { state: string; codeChallenge: string; redirectUri: string }
export type OAuthFinish = { code: string; codeVerifier: string; redirectUri: string }

/** One place a sign-in may post to (a space), for the creator to choose from. */
export type Destination = Pick<ConnectedAccount, "externalId" | "handle" | "displayName" | "avatarUrl" | "profileUrl">

/** What a network gives for a sign-in of kind "session": its own tokens
    for the person, and what else posting needs. The places those tokens
    may post to are asked for separately (`destinations`); each one the
    creator chooses becomes a connected account carrying the same tokens
    and meta. */
export type SessionLink = {
  tokens: TokenSet
  meta: Record<string, unknown>
}

export type AdapterConnect =
  | { kind: "credentials"; connect(values: Record<string, string>): Promise<ConnectedAccount> }
  | {
      kind: "oauth"
      authorizeUrl(start: OAuthStart): string
      /** One consent can cover several accounts (a person's pages). */
      exchange(finish: OAuthFinish): Promise<ConnectedAccount[]>
    }
  | {
      kind: "session"
      /** Trades a Firebase ID token seconds old, from the person the
          studio has signed in, for the network's own sign-in. `person` is
          what the studio knows of them, for a network that needs a name
          to make an account; null when no account may be made for them
          (at sign-in, where they have not asked for one). Throws
          ConnectError when the network will not have them. */
      exchange(idToken: string, person: { email: string; name: string | null } | null): Promise<SessionLink>
      /** The places the person may post to now, which can be none. */
      destinations(accessToken: string): Promise<Destination[]>
    }

export type NetworkAdapter = {
  id: string
  /** False when this deployment lacks what the network needs (its app's keys). */
  isConfigured(): boolean
  connect: AdapterConnect
  /** Trades the refresh token for new tokens. Absent when tokens do not expire. */
  refresh?(account: { refreshToken: string; meta: Record<string, unknown> }): Promise<TokenSet>
  /** How long before an access token runs out it should be renewed. A few
      minutes by default; days for a network whose token cannot be renewed
      once it has expired, so an idle account is kept alive by housekeeping. */
  refreshAheadMs?: number
  /** Tells the network that the studio's access to an account is over, when
      the creator disconnects it. Absent where the network has no such call
      or its rules do not ask for one. The studio has already forgotten the
      tokens by then, so a failure here is logged and nothing more. */
  revoke?(tokens: { accessToken: string | null; refreshToken: string | null }): Promise<void>
  /** Asks the network what it says now about a connected account and
      about the posts the studio sent there. Present on a network whose
      rules let the studio keep what it was told only while that is read
      again on a schedule, and have it deleted once access is gone
      (YouTube). The studio asks once a day (lib/publish/recheck.ts), and
      such a network also sets NetworkRules.forgetsOnDisconnect. Throws
      ReauthError when the network no longer accepts the sign-in. */
  recheck?(account: { accessToken: string | null; externalId: string; postIds: string[] }): Promise<AccountCheck>
  publish(job: PublishJob): Promise<PublishResult>
  /** Asks how a `processing` post is going. Must be safe to call twice. */
  checkStatus(job: PublishJob, handle: unknown): Promise<PublishResult>
}

/* How an adapter says an attempt ended without a post. Anything else it
   throws while publishing is treated as "nobody knows" (see worker.ts), so
   an adapter should throw one of these whenever it does know. */

/** What the network itself reported about a failure: its own error code, a
    trace id its support can look up. An adapter may set it on any of the
    errors below; the worker keeps it in the post's history (the event's
    `network`). It is for whoever looks into a failure, never shown to the
    creator. */
export type NetworkReport = Record<string, string | number | boolean>

export class PublishError extends Error {
  report?: NetworkReport
}

/** The post did not go out and trying again may work (rate limit, 5xx). */
export class RetryableError extends PublishError {
  code: string
  retryAfterMs?: number
  constructor(message: string, options: { code?: string; retryAfterMs?: number } = {}) {
    super(message)
    this.name = "RetryableError"
    this.code = options.code ?? "retryable"
    this.retryAfterMs = options.retryAfterMs
  }
}

/** The post did not go out and trying again will not help (rejected content). */
export class FatalError extends PublishError {
  code: string
  constructor(message: string, options: { code?: string } = {}) {
    super(message)
    this.name = "FatalError"
    this.code = options.code ?? "rejected"
  }
}

/** The network no longer accepts this account's sign-in. The post did not
    go out; the creator has to connect the account again. */
export class ReauthError extends PublishError {
  code = "reauth_required"
  constructor(message = "The network no longer accepts this account's sign-in.") {
    super(message)
    this.name = "ReauthError"
  }
}

/** The request that would have made the post broke off before the network
    answered, so the post may or may not exist. Never retried by itself,
    whichever step it came from. */
export class UnknownOutcomeError extends PublishError {
  code = "unknown_outcome"
  constructor(message: string) {
    super(message)
    this.name = "UnknownOutcomeError"
  }
}

/** A refusal the creator should read when connecting an account (a wrong password). */
export class ConnectError extends Error {
  /** A short name for the refusal, for when only a code can travel (a redirect's address). */
  code: string
  constructor(message: string, code = "failed") {
    super(message)
    this.name = "ConnectError"
    this.code = code
  }
}
