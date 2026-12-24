import { cookies } from "next/headers"

import { linkCookieName, linkCookieOptions, sessionNetworks } from "@/lib/publish/session-connect"
import { isFromThisSite, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session"

/* Ends the session: the "Sign out" form posts here. It drops the studio's
   cookie, and with it the cookie of any network that took this sign-in as
   its own (lib/publish/session-connect.ts), and nothing more. The
   person's Firebase account is shared with the WeBuddhist apps, and
   signing out of the studio must not sign them out there (lib/session.ts).

   Open to anyone on purpose: signing out needs no proof of who you are,
   only that our own page asked. */
export async function POST(request: Request) {
  if (!isFromThisSite(request)) return new Response(null, { status: 403 })
  const jar = await cookies()
  jar.set(SESSION_COOKIE, "", sessionCookieOptions(0))
  for (const network of sessionNetworks()) jar.set(linkCookieName(network), "", linkCookieOptions(0))
  // 303: the browser follows with a GET, to the landing page.
  return new Response(null, { status: 303, headers: { Location: "/" } })
}
