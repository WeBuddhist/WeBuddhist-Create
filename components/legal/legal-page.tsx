import type { Metadata } from "next"
import type { ReactNode } from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"

import { defaultLocale } from "@/i18n/locales"
import { legal, site } from "@/lib/site"

/* The frame of a legal page: its title, when it last changed, then the
   text. The text is written as plain headings, paragraphs and lists; the
   one class string below is what sets them, so the three pages read alike
   and none of them carries styling of its own.

   The text itself is the organisation's and is in English in every
   language: the pages hold it, not the messages. What this frame says
   around it is translated, and in another language it says, in one quiet
   line, that the page is in English and that the English is what
   applies. */

const text =
  "text-base leading-relaxed text-pretty " +
  "[&_h2]:mt-12 [&_h2]:scroll-mt-6 [&_h2]:text-xl [&_h2]:leading-snug [&_h2]:font-heading [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-balance " +
  "[&_h3]:mt-8 [&_h3]:font-heading [&_h3]:text-base [&_h3]:font-semibold " +
  "[&_p]:mt-4 [&_ul]:mt-4 [&_ol]:mt-4 " +
  "[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-5 [&_ol]:pl-5 [&_li]:mt-2 [&_li]:pl-1 " +
  "[&_strong]:font-semibold " +
  "[&_a]:font-medium [&_a]:underline [&_a]:decoration-border [&_a]:underline-offset-4 [&_a]:outline-offset-4 [&_a]:outline-primary " +
  "[&_a]:transition-colors [&_a]:duration-150 [&_a:hover]:decoration-foreground [&_a:focus-visible]:outline-2 [&_a]:break-words"

/** What a legal page is called and what it is about, for its tab and for
    a search result, in the reader's language. `id` is the page's in
    lib/site.ts; its name is the one every link to it uses (common.legal). */
export async function legalMetadata(id: (typeof legal.pages)[number]["id"]): Promise<Metadata> {
  const t = await getTranslations()
  const page = legal.pages.find((candidate) => candidate.id === id)
  return {
    alternates: page ? { canonical: page.href } : undefined,
    title: `${t(`common.legal.${id}`)} · ${site.name}`,
    description: t(`legal.${id}.metaDescription`, { site: site.name }),
  }
}

/** The day the pages last changed. `legal.updated` is written the English
    way ("16 December 2026") and English shows it as written; another
    language writes the same day its own way. */
function useUpdated(): string {
  const locale = useLocale()
  const format = useFormatter()
  if (locale === defaultLocale) return legal.updated
  const day = new Date(`${legal.updated} UTC`)
  return Number.isNaN(day.getTime()) ? legal.updated : format.dateTime(day, { dateStyle: "long", timeZone: "UTC" })
}

export function LegalPage({ title, lead, children }: { title: string; lead: ReactNode; children: ReactNode }) {
  const t = useTranslations("legal")
  const english = useLocale() === defaultLocale
  const updated = useUpdated()

  return (
    <article className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
      <header>
        <h1 className="text-3xl leading-[1.1] font-heading font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{t("page.lastUpdated", { date: updated })}</p>
        {english ? null : <p className="mt-1 text-sm text-pretty text-muted-foreground">{t("englishOnly")}</p>}
        <p className="mt-6 text-lg leading-relaxed text-pretty text-muted-foreground">{lead}</p>
      </header>
      <div className={text}>{children}</div>
    </article>
  )
}

/** A link to somewhere else. Opens in place: a policy page is not a place
    people need kept open behind them. */
export function Out({ href, children }: { href: string; children?: ReactNode }) {
  return <a href={href}>{children ?? href}</a>
}

/** The address requests go to, as a link that opens an email. */
export function ContactEmail({ subject }: { subject?: string }) {
  const href = `mailto:${legal.email}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`
  return <a href={href}>{legal.email}</a>
}

/** Who runs the studio and how to reach them: the last section of each page. */
export function Contact() {
  return (
    <>
      <h2 id="contact">Contact</h2>
      <p>
        Write to <ContactEmail />, or by post to:
      </p>
      <p>
        {legal.operator}
        <br />
        {legal.address}
      </p>
    </>
  )
}
