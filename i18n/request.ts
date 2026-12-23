import * as rootParams from "next/root-params"
import { cookies, headers } from "next/headers"
import { notFound } from "next/navigation"
import { getRequestConfig } from "next-intl/server"

import { loadMessages } from "@/messages"

import { defaultLocale, isLocale, LOCALE_COOKIE, localeFromAcceptLanguage, type Locale } from "./locales"

/* What next-intl asks for on the server: which language this is, and its
   messages. Every getTranslations, useTranslations and getLocale in a
   Server Component, a Server Action or a Route Handler ends up here.

   A page knows its language from its address: every page is under
   app/[locale], so the language is a root parameter, readable anywhere in
   the render without making the page request-time. That is what lets each
   language's pages keep their static shell under Cache Components.

   A Server Action and a Route Handler are not renders and have no root
   parameters. An action is a POST to the page it was called from, so the
   proxy has already named the language in a header; a handler under /api
   is not seen by the proxy, and goes by what the browser sends with every
   request: the cookie of a language someone picked, else the languages
   the browser asks for. */
export default getRequestConfig(async ({ locale, requestLocale }) => {
  const resolved = isLocale(locale) ? locale : await currentLocale(requestLocale)
  return { locale: resolved, messages: await loadMessages(resolved) }
})

async function currentLocale(fromProxy: Promise<string | undefined>): Promise<Locale> {
  let fromAddress: string | undefined
  let rendering = true
  try {
    fromAddress = await rootParams.locale()
  } catch {
    // Not a render: next/root-params refuses Server Actions and Route Handlers.
    rendering = false
  }
  if (isLocale(fromAddress)) return fromAddress
  // An address under app/[locale] whose first part is no language of ours.
  // The proxy never lets one through; this is for a request it did not see.
  if (rendering) notFound()

  const named = await fromProxy
  if (isLocale(named)) return named
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value
  if (isLocale(chosen)) return chosen
  return localeFromAcceptLanguage((await headers()).get("accept-language")) ?? defaultLocale
}
