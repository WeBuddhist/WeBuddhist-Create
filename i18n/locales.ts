/* The languages the studio speaks. Plain values: the proxy, the server and
   the browser all read this file, so nothing here may touch any of them.

   Adding a language is a line in each list here, a folder of messages
   (messages/<locale>/, one file per part of the studio, the same names as
   messages/en/), and a font for its script if Inter does not draw it
   (app/[locale]/layout.tsx and app/globals.css). docs/architecture.md
   has the whole of it. */

/** English first: it is the language every other falls back to. */
export const locales = ["en", "zh-Hans", "zh-Hant", "hi"] as const

export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = "en"

/** The cookie that remembers a language someone picked (i18n/routing.ts). */
export const LOCALE_COOKIE = "NEXT_LOCALE"

/** Each language's name in its own script, which is how a person who reads
    only that language finds it in the menu. Never translated. */
export const localeNames: Record<Locale, string> = {
  en: "English",
  "zh-Hans": "简体中文",
  "zh-Hant": "繁體中文",
  hi: "हिन्दी",
}

export const isLocale = (value: unknown): value is Locale => typeof value === "string" && (locales as readonly string[]).includes(value)

/* A browser says which languages its owner reads (Accept-Language). This
   is the studio's own answer to "which of ours is that?", and it is strict
   on purpose: a language we do not have gets English.

   The usual "best fit" matching is looser. It hands Tibetan (bo) to
   Chinese, because the data it works from calls them neighbours, and that
   is the wrong page to show a Tibetan reader. Chinese is told apart by
   script where the browser names one (zh-Hant), and by place where it does
   not: Taiwan, Hong Kong and Macau write traditional characters. */
const TRADITIONAL_REGIONS = new Set(["tw", "hk", "mo"])

export function localeForLanguage(tag: string): Locale | null {
  const [language, ...rest] = tag.trim().toLowerCase().split("-")
  if (language === "en") return "en"
  if (language === "hi") return "hi"
  if (language === "zh") {
    if (rest.includes("hant")) return "zh-Hant"
    if (rest.includes("hans")) return "zh-Hans"
    return rest.some((part) => TRADITIONAL_REGIONS.has(part)) ? "zh-Hant" : "zh-Hans"
  }
  return null
}

/** The first of ours among the languages a browser lists, most wanted
    first, or null when it lists none of them. Reads the header as browsers
    write it: "zh-TW,zh;q=0.9,en;q=0.8". */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null
  const wanted = header
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";")
      const q = params.map((param) => param.trim()).find((param) => param.startsWith("q="))
      const weight = q ? Number(q.slice(2)) : 1
      return { tag, weight: Number.isFinite(weight) ? weight : 0, index }
    })
    .filter((entry) => entry.tag && entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
  for (const { tag } of wanted) {
    const locale = localeForLanguage(tag)
    if (locale) return locale
  }
  return null
}

/** A path without the language it was asked in: "/hi/studio" is "/studio"
    in Hindi. English has no prefix, so a path without one comes back as it
    is, with no language named. */
export function splitLocale(pathname: string): { locale: Locale | null; pathname: string } {
  const [, first, ...rest] = pathname.split("/")
  const locale = locales.find((candidate) => candidate.toLowerCase() === first?.toLowerCase())
  if (!locale) return { locale: null, pathname }
  return { locale, pathname: `/${rest.join("/")}` }
}

/** The same path in a language: the reverse of splitLocale. */
export function withLocale(pathname: string, locale: Locale | null): string {
  if (!locale || locale === defaultLocale) return pathname
  return pathname === "/" ? `/${locale}` : `/${locale}${pathname}`
}
