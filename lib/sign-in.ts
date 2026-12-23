/* The addresses of signing in and out, and the rule for where a sign-in may
   lead. Plain values and functions: the sign-in page's browser code imports
   this, so nothing here may touch the server. Who is signed in is
   lib/session.ts and lib/auth.ts. */

import { splitLocale } from "@/i18n/locales"

/** Our sign-in page. */
export const LOGIN_PATH = "/login"

/** Where sign-in lands when nothing says otherwise. */
export const DEFAULT_RETURN_TO = "/studio"

/** POST a Firebase ID token here to start a session (app/api/session). */
export const SESSION_PATH = "/api/session"

/** POST here, as a form, to end the session. */
export const LOGOUT_PATH = "/api/session/end"

/** A returnTo we are willing to send someone to: a path on this site.
    Anything else (an absolute URL, a protocol-relative one, nothing at all)
    falls back to the default, so the query string can never become an open
    redirect. The sign-in page itself is never a destination. */
export function safeReturnTo(value: string | string[] | null | undefined): string {
  const path = Array.isArray(value) ? value[0] : value
  if (!path || !path.startsWith("/") || path.startsWith("//") || /[\\\r\n]/.test(path)) {
    return DEFAULT_RETURN_TO
  }
  // In any language: "/hi/login" is the sign-in page too.
  if (splitLocale(path.split(/[?#]/)[0]).pathname === LOGIN_PATH) return DEFAULT_RETURN_TO
  return path
}

/** Our sign-in page, which comes back to `path`. */
export function loginUrl(path: string = DEFAULT_RETURN_TO) {
  return `${LOGIN_PATH}?${new URLSearchParams({ returnTo: safeReturnTo(path) })}`
}
