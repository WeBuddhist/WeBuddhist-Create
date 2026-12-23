import type { MetadataRoute } from "next"

import { defaultLocale, locales } from "@/i18n/locales"
import { site } from "@/lib/site"

/* What crawlers may read. The home page and the policies are for everyone;
   the studio and sign-in are someone's own, in every language, and /api
   answers only to the studio. */
const own = ["/studio", "/login"]
const inOtherLanguages = locales.filter((locale) => locale !== defaultLocale).flatMap((locale) => own.map((path) => `/${locale}${path}`))

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...own, ...inOtherLanguages, "/api/"] },
    sitemap: `${site.url}/sitemap.xml`,
  }
}
