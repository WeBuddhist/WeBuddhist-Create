import "server-only"
import { getLocale } from "next-intl/server"

import type { Locale } from "./locales"
import { redirect } from "./navigation"

/** Leaves for `href` in the language of the request, from a Server Action
    or a page: redirect("/studio/publish") from next/navigation would drop
    a Hindi reader on the English page for a moment before the proxy sent
    them on. Never returns. */
export async function redirectTo(href: string): Promise<never> {
  return redirect({ href, locale: (await getLocale()) as Locale })
}
