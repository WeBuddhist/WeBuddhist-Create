import { cookies } from "next/headers"
import { z } from "zod"

import { db } from "@/lib/db"
import { renewSessionConnections } from "@/lib/publish/session-connect"
import { isFromThisSite, isSessionConfigured, SESSION_COOKIE, sessionCookieOptions, SessionRefused, startSession } from "@/lib/session"
import { findOrCreateUser } from "@/lib/users"

/* Starts a session. The sign-in page posts the ID token Firebase gave it
   (components/login/sign-in-card.tsx); if the token is good, the answer
   sets the session cookie and the page moves on.

   The same token, while it is seconds old, renews the creator's sign-in
   at a network that took the studio's own sign-in as its own (WeBuddhist
   Studio). That is done before answering, so the tokens are new by the
   time any page asks for them, and never stands in the way of signing in.

   This handler cannot ask who is calling, because answering that is its
   job. It checks instead that one of our own pages sent the request, and
   lib/session.ts checks the token. */

const Body = z.object({ idToken: z.string().min(1).max(8192) })

export async function POST(request: Request) {
  if (!isSessionConfigured()) return Response.json({ error: "not-configured" }, { status: 503 })
  if (!isFromThisSite(request)) return Response.json({ error: "forbidden" }, { status: 403 })

  const body = Body.safeParse(await request.json().catch(() => null))
  if (!body.success) return Response.json({ error: "invalid" }, { status: 400 })

  try {
    const { cookie, maxAge, session } = await startSession(body.data.idToken)
    ;(await cookies()).set(SESSION_COOKIE, cookie, sessionCookieOptions(maxAge))
    try {
      const user = await findOrCreateUser(db(), session)
      await renewSessionConnections(db(), user, body.data.idToken)
    } catch (error) {
      console.warn("[session] could not renew connected networks:", error instanceof Error ? error.message : "unknown error")
    }
    return new Response(null, { status: 204 })
  } catch (error) {
    if (error instanceof SessionRefused) return Response.json({ error: error.reason }, { status: 401 })
    // Never the error itself: it can carry the token.
    console.error("[session] could not start a session:", error instanceof Error ? error.message : "unknown error")
    return Response.json({ error: "failed" }, { status: 500 })
  }
}
