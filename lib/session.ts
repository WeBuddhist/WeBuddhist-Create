import "server-only"
import { cert, getApps, initializeApp, type App } from "firebase-admin/app"
import { getAuth, type DecodedIdToken } from "firebase-admin/auth"

/* The studio's session, kept by Firebase Authentication.

   Signing in happens in the browser (components/login/sign-in-card.tsx):
   Firebase opens Google or Apple and hands the page a short-lived ID token.
   The page posts that token to /api/session, which swaps it here for a
   Firebase session cookie. From then on the cookie is all the browser
   holds, and this file is the only place that reads it.

   The Firebase project is shared with the WeBuddhist apps, so the same
   person has the same account in all of them. The service account behind
   this file can manage every account in that project: the studio only
   ever creates and checks session cookies with it. In particular it never
   revokes a person's tokens, because that would sign them out of the apps
   as well; signing out of the studio just drops the cookie.

   Required env: NEXT_PUBLIC_FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL,
   FIREBASE_PRIVATE_KEY, APP_BASE_URL. */

/** The name Firebase's own hosting expects; any name works on Render. */
export const SESSION_COOKIE = "__session"

/** Firebase lets a session cookie live two weeks at most. */
const SESSION_SECONDS = 14 * 24 * 60 * 60

/** A token is only swapped for a session straight after signing in, so a
    token stolen later cannot be turned into two weeks of access. */
const FRESH_SIGN_IN_SECONDS = 5 * 60

/** How often a session is checked against Firebase itself, to notice an
    account that was disabled or signed out everywhere. In between, the
    cookie's signature and expiry are checked on this machine alone. */
const RECHECK_MS = 60 * 1000

const APP_NAME = "studio"

/** Whether the Firebase variables are present. Without them the proxy lets
    every request through and nobody is signed in, so the public pages run
    in a fresh checkout. */
export function isSessionConfigured() {
  return !!(
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY &&
    process.env.APP_BASE_URL
  )
}

function app(): App {
  return (
    getApps().find((candidate) => candidate.name === APP_NAME) ??
    initializeApp(
      {
        credential: cert({
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          // A host's settings page stores the key on one line, with \n
          // written out where the line breaks belong.
          privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
        }),
      },
      APP_NAME,
    )
  )
}

export type Session = {
  /** Firebase's id for the account: the same in every WeBuddhist app. */
  uid: string
  /** Trimmed and lower-cased. Always a verified address. */
  email: string
  name: string | null
  picture: string | null
  /** Which window the person signed in through, for asking them to confirm
      who they are in the same one; null for a way in the studio does not offer. */
  provider: SignInProvider | null
}

export type SignInProvider = "google" | "apple"

const PROVIDERS: Record<string, SignInProvider> = { "google.com": "google", "apple.com": "apple" }

/** What the studio accepts as a person: an account with an email address
    that the provider has verified. The studio finds a returning creator's
    work by that address (lib/users.ts), so an unverified one would let a
    stranger claim it. A phone-only account has none. */
function toSession(token: DecodedIdToken): Session | null {
  if (!token.uid || !token.email || token.email_verified !== true) return null
  return {
    uid: token.uid,
    email: token.email.trim().toLowerCase(),
    name: typeof token.name === "string" && token.name ? token.name : null,
    picture: typeof token.picture === "string" && token.picture ? token.picture : null,
    provider: PROVIDERS[token.firebase?.sign_in_provider ?? ""] ?? null,
  }
}

export class SessionRefused extends Error {
  constructor(
    /** `invalid`: not a token Firebase issued for this project, or expired.
        `stale`: the sign-in it came from is too old. `unverified`: the
        account has no verified email address. */
    public readonly reason: "invalid" | "stale" | "unverified",
  ) {
    super(`session refused: ${reason}`)
    this.name = "SessionRefused"
  }
}

/** Who an ID token from a sign-in just made is for. Throws SessionRefused
    when the token is not Firebase's, the sign-in behind it is too old, or
    the account has no verified email address. */
export async function verifyFreshIdToken(idToken: string): Promise<Session> {
  const auth = getAuth(app())
  let token: DecodedIdToken
  try {
    token = await auth.verifyIdToken(idToken)
  } catch (error) {
    if (isAuthError(error)) throw new SessionRefused("invalid")
    throw error
  }
  if (Date.now() / 1000 - token.auth_time > FRESH_SIGN_IN_SECONDS) throw new SessionRefused("stale")
  const session = toSession(token)
  if (!session) throw new SessionRefused("unverified")
  return session
}

/** Swaps the ID token of someone who has just signed in for a session
    cookie's value, and says who they are. Throws SessionRefused when the
    token will not do. */
export async function startSession(idToken: string): Promise<{ cookie: string; maxAge: number; session: Session }> {
  const session = await verifyFreshIdToken(idToken)
  const cookie = await getAuth(app()).createSessionCookie(idToken, { expiresIn: SESSION_SECONDS * 1000 })
  return { cookie, maxAge: SESSION_SECONDS, session }
}

/** When each cookie was last checked against Firebase. */
const checkedAt = new Map<string, number>()

/** Who a session cookie belongs to, or null when it is missing, forged,
    expired, or its account has been disabled or signed out everywhere.

    The proxy and lib/auth.ts both ask here, so they can never disagree and
    bounce a person between the studio and the sign-in page. */
export async function readSession(cookie: string | undefined): Promise<Session | null> {
  if (!cookie || !isSessionConfigured()) return null
  const auth = getAuth(app())

  let token: DecodedIdToken
  try {
    token = await auth.verifySessionCookie(cookie)
  } catch (error) {
    if (!isAuthError(error)) console.warn("[session] could not check a session cookie:", describe(error))
    return null
  }

  const now = Date.now()
  if (now - (checkedAt.get(cookie) ?? 0) > RECHECK_MS) {
    try {
      await auth.verifySessionCookie(cookie, true)
    } catch (error) {
      if (isEnded(error)) {
        checkedAt.delete(cookie)
        return null
      }
      // Firebase could not be reached. The cookie itself is sound, so the
      // person stays signed in and the check is made again next time.
      console.warn("[session] could not ask Firebase about a session:", describe(error))
      return toSession(token)
    }
    if (checkedAt.size > 10_000) checkedAt.clear()
    checkedAt.set(cookie, now)
  }
  return toSession(token)
}

/** The options the session cookie is set with; `maxAge: 0` removes it. */
export function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    // Not on http://localhost, where a Secure cookie would never be sent.
    secure: process.env.APP_BASE_URL?.startsWith("https://") ?? false,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  }
}

/** Whether a request that changes the session was made by one of our own
    pages. Without this another site could quietly sign a visitor in to an
    account of its choosing, or sign them out. Browsers name the page a
    POST comes from; one that names nobody is refused. */
export function isFromThisSite(request: Request) {
  const base = process.env.APP_BASE_URL
  if (!base) return false
  const origin = request.headers.get("origin")
  if (origin) return origin === new URL(base).origin
  return request.headers.get("sec-fetch-site") === "same-origin"
}

function code(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : ""
}

/** Firebase's answer about the token itself, as opposed to a failure to
    reach Firebase or a mistake in our settings. */
function isAuthError(error: unknown) {
  return [
    "auth/argument-error",
    "auth/id-token-expired",
    "auth/id-token-revoked",
    "auth/invalid-id-token",
    "auth/session-cookie-expired",
    "auth/session-cookie-revoked",
    "auth/invalid-session-cookie",
    "auth/user-disabled",
    "auth/user-not-found",
  ].includes(code(error))
}

function isEnded(error: unknown) {
  return ["auth/session-cookie-revoked", "auth/user-disabled", "auth/user-not-found", "auth/session-cookie-expired"].includes(code(error))
}

/** An error's code or message, never the token it was about. */
function describe(error: unknown) {
  return code(error) || (error instanceof Error ? error.message : String(error))
}
