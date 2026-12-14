import "server-only"

import { FatalError, ReauthError, RetryableError, UnknownOutcomeError, type NetworkReport, type PublishError } from "@/lib/publish/types"

/* What Instagram, Threads and Facebook Pages share: Meta's Graph API. One
   way of calling it and one reading of its errors, so the three adapters
   differ only in what they send.

   Instagram and Threads post in two steps (make a "container", then
   publish it), and a container can only be published once. That makes
   their publish step safe to repeat. Facebook's create calls are not, and
   say so with `createsPost`. */

export const GRAPH_VERSION = "v27.0"

type Call = {
  method?: "GET" | "POST"
  token?: string
  params?: Record<string, string | undefined>
  /** True for a request that makes a post and cannot be undone or repeated
      safely: if it breaks off, nobody knows whether the post exists. */
  createsPost?: boolean
}

type MetaError = {
  message?: string
  type?: string
  code?: number
  error_subcode?: number
  is_transient?: boolean
  error_user_msg?: string
  fbtrace_id?: string
}
type GraphError = { error?: MetaError }

/** Rate limits: the app's, the user's, a Page's, a custom one, and the two "business use case" ones. */
const RATE_CODES = new Set([4, 17, 32, 613, 80001, 80002])

export async function graph<T>(name: string, url: string, call: Call = {}): Promise<T> {
  const method = call.method ?? "GET"
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(call.params ?? {})) if (value !== undefined) params.set(key, value)
  if (call.token) params.set("access_token", call.token)
  const target = method === "GET" ? `${url}?${params}` : url

  let response: Response
  try {
    response = await fetch(target, {
      method,
      ...(method === "POST" ? { body: params, headers: { "Content-Type": "application/x-www-form-urlencoded" } } : {}),
      signal: AbortSignal.timeout(60_000),
    })
  } catch (cause) {
    const message = `Could not reach ${name} (${cause instanceof Error ? cause.message : String(cause)}).`
    throw call.createsPost ? new UnknownOutcomeError(message) : new RetryableError(message, { code: "network" })
  }

  const body = (await response.json().catch(() => ({}))) as T & GraphError
  if (response.ok && !body.error) return body

  const failure = refusal(name, response.status, body.error ?? {}, call.createsPost)
  failure.report = report(response, body.error ?? {})
  throw failure
}

/** Which kind of failure Meta's answer is. */
function refusal(name: string, status: number, error: MetaError, createsPost?: boolean): PublishError {
  const said = error.error_user_msg || error.message || `HTTP ${status}`
  if (error.code === 190 || status === 401) return new ReauthError(`${name} no longer accepts this account's sign-in (${said}).`)
  // The account's own daily allowance: waiting a few minutes will not help.
  if (error.code === 9 && error.error_subcode === 2207042) {
    return new FatalError(`This account has reached ${name}'s limit on posts in 24 hours. Try again tomorrow.`, { code: "daily_limit" })
  }
  if (error.code !== undefined && RATE_CODES.has(error.code)) {
    return new RetryableError(`${name} is limiting how fast the studio can post.`, { code: "rate_limited", retryAfterMs: 5 * 60_000 })
  }
  if (error.code === 200 || error.code === 10) {
    return new FatalError(
      `${name} says the studio is not allowed to do this for the account (${said}). Connect the account again and allow everything it asks for.`,
      {
        code: "permission",
      },
    )
  }
  if (status >= 500 || error.is_transient) {
    if (createsPost) return new UnknownOutcomeError(`${name} failed while taking the post (${said}).`)
    return new RetryableError(`${name} had an error (${said}).`, { code: "server_error" })
  }
  return new FatalError(`${name} refused: ${said}`, { code: error.code ? `graph_${error.code}` : "rejected" })
}

/** Meta's own account of the failure, for the post's history: its codes tell
    one "unexpected error" from another, and its support asks for the trace
    id. When the answer was not JSON (a gateway's error page) only the
    status and the header's trace id are there. */
function report(response: Response, error: MetaError): NetworkReport {
  const said = {
    status: response.status,
    code: error.code,
    subcode: error.error_subcode,
    type: error.type,
    transient: error.is_transient,
    trace: error.fbtrace_id ?? response.headers.get("x-fb-trace-id") ?? undefined,
  }
  return Object.fromEntries(Object.entries(said).filter(([, value]) => value !== undefined)) as NetworkReport
}

/** Threads hands out a 60-day token that is renewed by presenting itself. */
export const SIXTY_DAY_REFRESH_AHEAD_MS = 7 * 24 * 60 * 60_000

export const expiresIn = (seconds: number | undefined) => (seconds ? new Date(Date.now() + seconds * 1000) : null)
