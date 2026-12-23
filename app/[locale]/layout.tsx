import type { Metadata, Viewport } from "next"
import { Geist, Inter, Noto_Sans_Devanagari, Noto_Serif_Tibetan } from "next/font/google"
import { NextIntlClientProvider } from "next-intl"
import { getLocale, getMessages, getTranslations } from "next-intl/server"
import "../globals.css"
import { ChineseFont } from "@/components/fonts/chinese-font"
import { ThemeProvider } from "@/components/theme-provider"
import { locales, type Locale } from "@/i18n/locales"
import { site } from "@/lib/site"
import { pick, type Messages } from "@/messages"

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
})

// Titles only (the `font-heading` utility, app/globals.css): a tight
// grotesque in the manner of the display faces the big AI products use,
// and open-licensed, which theirs are not.
const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
})

// Tibetan script only. Not preloaded: no Tibetan text is on screen at first
// paint, so the file is fetched when the first Tibetan glyph is needed.
const notoSerifTibetan = Noto_Serif_Tibetan({
  variable: "--font-noto-serif-tibetan",
  subsets: ["tibetan"],
  preload: false,
})

/* The scripts Inter does not draw. Noto Sans, as Tibetan is Noto Serif:
   one family across the studio's scripts, made to sit beside a Latin
   sans, and the most used open face for each. They stand behind Inter in
   every font stack (app/globals.css), so Latin letters and digits stay
   Inter's and each script falls through to its own face.

   Devanagari, for Hindi, is one small file and is declared here for every
   page: a name in the language menu needs it whatever the page's language.

   Chinese is different. Google serves a Chinese face as about a hundred
   files, each a slice of the characters, so that a browser fetches only
   the slices a page's text needs; but the stylesheet that lists the
   slices is itself some 100 KB for each face, and a stylesheet named by
   this layout would be sent with every page in every language. So each
   Chinese face is declared in a component of its own, which the browser
   fetches only on a page in that language
   (components/fonts/chinese-font.tsx). A page in English or Hindi never
   downloads either list, and shows a stray line of Chinese in the
   reader's own system face. */
const notoSansDevanagari = Noto_Sans_Devanagari({
  variable: "--font-noto-sans-devanagari",
  subsets: ["devanagari"],
  // Its width axis is not used, and without it the file is smaller.
  axes: [],
  preload: false,
})

const fonts = [inter, geist, notoSerifTibetan, notoSansDevanagari].map((font) => font.variable).join(" ")

/* What a shared link's card calls each language (Open Graph's own codes). */
const openGraphLocale: Record<Locale, string> = { en: "en_US", "zh-Hans": "zh_CN", "zh-Hant": "zh_TW", hi: "hi_IN" }

/* The parts of the messages a page outside the studio can show from the
   browser: the language menu, the sign-in card, the docs' menu, an error
   screen. The studio adds its own (app/[locale]/studio/layout.tsx). */
const PUBLIC_PARTS = ["common", "home", "login", "docs", "legal"] as const satisfies readonly (keyof Messages)[]

/** One static shell for each language. */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }))
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as Locale
  const t = await getTranslations("common.site")
  return {
    // Relative addresses below, and the shared link's picture, are made
    // absolute with this.
    metadataBase: new URL(site.url),
    title: `${site.name} · ${t("tagline")}`,
    description: t("description"),
    applicationName: site.name,
    keywords: ["Buddhist", "Dharma", "creator studio", "teachings", "video", "publishing", "WeBuddhist"],
    // The card a shared link shows. Each page's own title and description
    // fill in the rest, and app/opengraph-image.tsx is the picture.
    openGraph: {
      type: "website",
      siteName: site.name,
      locale: openGraphLocale[locale],
      alternateLocale: locales.filter((other) => other !== locale).map((other) => openGraphLocale[other]),
    },
    twitter: { card: "summary_large_image" },
    // The studio and sign-in say noindex for themselves.
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    },
  }
}

export const viewport: Viewport = {
  // The browser's own chrome around the page, where it is coloured. It goes
  // by the system: a choice made in a header does not reach it.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#131211" },
  ],
}

/* Every page is under this folder, whose name is the page's language
   (i18n/routing.ts). The language is read from the address and nowhere
   else, so each language's pages are prerendered like any other. */
export default async function RootLayout({ children }: LayoutProps<"/[locale]">) {
  const locale = await getLocale()
  const messages = await getMessages()
  const t = await getTranslations("common")

  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      className={`${fonts} h-full antialiased`}
      // The theme's class is on this element before React gets here (components/theme-provider.tsx).
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ChineseFont locale={locale} />
        <NextIntlClientProvider messages={pick(messages, PUBLIC_PARTS)}>
          <ThemeProvider>
            {/* First in the tab order and off the top of the screen until the
                keyboard reaches it. Every page marks its content with id="content". */}
            <a
              href="#content"
              className="fixed top-3 left-3 z-50 -translate-y-20 bg-background px-3 py-2 text-sm font-medium outline-2 outline-primary focus-visible:translate-y-0 motion-safe:transition-transform motion-safe:duration-150"
            >
              {t("skipToContent")}
            </a>
            {children}
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
