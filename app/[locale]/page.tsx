import type { Metadata } from "next"
import { getLocale } from "next-intl/server"

import { Footer } from "@/components/home/footer"
import { Hero } from "@/components/home/hero"
import { Integrations } from "@/components/home/integrations"
import { Library } from "@/components/home/library"
import { Features } from "@/components/home/sections"
import { withLocale, type Locale } from "@/i18n/locales"

// Each language's home page is its own page, not a copy of the English one.
export async function generateMetadata(): Promise<Metadata> {
  return { alternates: { canonical: withLocale("/", (await getLocale()) as Locale) } }
}

export default function Home() {
  return (
    <>
      <main id="content" tabIndex={-1} className="outline-none">
        <Hero />
        <Features />
        <Library />
        <Integrations />
      </main>
      <Footer />
    </>
  )
}
