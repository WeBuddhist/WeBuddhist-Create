import { NextRequest, NextResponse } from "next/server"
import createIntlProxy from "next-intl/middleware"

import { defaultLocale, localeFromAcceptLanguage, splitLocale, withLocale } from "@/i18n/locales"
import { routing } from "@/i18n/routing"
import { isSessionConfigured, readSession, SESSION_COOKIE } from "@/lib/session"
import { LOGIN_PATH, loginUrl, safeReturnTo } from "@/lib/sign-in"

/* Two things happen to a page request before it renders: the studio is
   kept to people who are signed in, and the page is found in the reader's
   language.

   Signing in. The studio needs a session before it renders; the landing
   page does not. Someone who arrives at the studio without a session goes
   to our /login page and comes back to where they were heading. Someone
   who already has a session is sent on from /login, so a stale bookmark
   never shows the sign-in page. Both keep the language of the address
   they came by.

   This is the first check, not the only one: every page, server action and
   route handler asks lib/auth.ts again. Both ask the same function
   (readSession), so they cannot disagree.

   Language. Every page is under app/[locale] (i18n/routing.ts says how a
   language shows in an address). next-intl's handler sends an address
   without a language to the reader's, and shows English at the addresses
   it has always had. It is told which languages the browser asks for by
   our own strict reading (i18n/locales.ts), not its looser one. */

const inLanguage = createIntlProxy(routing)

let warned = false

export async function proxy(request: NextRequest) {
  const { search, searchParams, origin } = request.nextUrl
  const { locale, pathname } = splitLocale(request.nextUrl.pathname)
  const isLogin = pathname === LOGIN_PATH
  const isStudio = pathname === "/studio" || pathname.startsWith("/studio/")

  if ((isLogin || isStudio) && !isSessionConfigured()) {
    if (!warned) {
      warned = true
      console.warn("Firebase is not configured (see .env.example): sign-in is off.")
    }
  } else if (isLogin || isStudio) {
    const session = await readSession(request.cookies.get(SESSION_COOKIE)?.value)
    if (isLogin && session) return NextResponse.redirect(new URL(safeReturnTo(searchParams.get("returnTo")), origin))
    // The way back is the address as it was asked for, language and all.
    if (isStudio && !session) return NextResponse.redirect(new URL(withLocale(loginUrl(request.nextUrl.pathname + search), locale), origin))
  }

  return inLanguage(strictAboutLanguages(request))
}

/** The same request, asking only for the one of our languages its browser
    wants most (English when it wants none of them). next-intl matches what
    it is given loosely; this is what makes the match ours. */
function strictAboutLanguages(request: NextRequest): NextRequest {
  const headers = new Headers(request.headers)
  headers.set("accept-language", localeFromAcceptLanguage(request.headers.get("accept-language")) ?? defaultLocale)
  return new NextRequest(request, { headers })
}

export const config = {
  // Every page, in any language. Not /api (it asks who is calling for
  // itself, and is not in any language's folder), not Next's own files,
  // not the picture a shared link shows, and not anything with a dot in
  // its name (the icons, robots.txt, sitemap.xml, files under public/).
  matcher: "/((?!api|_next|opengraph-image|.*\\..*).*)",
}
