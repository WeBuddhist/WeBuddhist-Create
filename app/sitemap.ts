import type { MetadataRoute } from "next"

import { defaultLocale, locales, withLocale, type Locale } from "@/i18n/locales"
import { docsPages } from "@/lib/docs"
import { legal, site } from "@/lib/site"

/* The pages a search engine may list: the home page, the docs and the
   policies. Signing in and the studio are left out; app/robots.ts turns
   crawlers away from them and their pages say noindex. Nothing here changes
   between builds, so the file is made once.

   A page is listed once, at its English address, with its other languages
   beside it (hreflang), so a search in Hindi or Chinese is sent to that
   language's page and the four are not taken for copies of each other. */
// The home page is the bare address, without a closing slash.
const address = (path: string, locale: Locale) => `${site.url}${withLocale(path, locale)}`.replace(/\/$/, "")

function entry(path: string, rest: Omit<MetadataRoute.Sitemap[number], "url" | "alternates">): MetadataRoute.Sitemap[number] {
  return {
    url: address(path, defaultLocale),
    alternates: {
      languages: {
        ...Object.fromEntries(locales.map((locale) => [locale, address(path, locale)])),
        "x-default": address(path, defaultLocale),
      },
    },
    ...rest,
  }
}

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    entry("/", { changeFrequency: "weekly", priority: 1 }),
    ...docsPages().map((page) => entry(page.url, { changeFrequency: "monthly", priority: 0.6 })),
    ...legal.pages.map((page) => entry(page.href, { changeFrequency: "monthly", priority: 0.3 })),
  ]
}
