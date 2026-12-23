import { defineRouting } from "next-intl/routing"

import { defaultLocale, LOCALE_COOKIE, locales } from "./locales"

/* How a language shows in an address. English keeps the addresses it has
   always had (/studio/publish); every other language is the same address
   behind its own name (/hi/studio/publish). So a link written before the
   studio spoke anything else still works, and a page in a language can be
   shared in that language.

   An address without a language is answered in the one the visitor chose
   last (the cookie), else the first of ours their browser asks for, else
   English. The proxy does that (proxy.ts). The cookie is set only when
   someone picks a language their browser did not ask for, and lasts a
   year, so the choice is not forgotten when the browser closes. The
   privacy policy lists it. */
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: "as-needed",
  localeCookie: { name: LOCALE_COOKIE, maxAge: 60 * 60 * 24 * 365 },
})
