import type { Metadata } from "next"
import { Suspense } from "react"
import { NextIntlClientProvider } from "next-intl"
import { getMessages, getTranslations } from "next-intl/server"

import { QueryProvider } from "@/components/query-provider"
import { Account, AccountSkeleton } from "@/components/studio/account"
import { StudioShell } from "@/components/studio/studio-shell"
import { Toaster } from "@/components/ui/toast"
import { site } from "@/lib/site"
import { pick, type Messages } from "@/messages"

/* What the studio's pages can say from the browser: the shared words and
   every tool's. The home page's, the docs' and the policies' stay out. */
const STUDIO_PARTS = [
  "common",
  "studio",
  "library",
  "script",
  "storybook",
  "publish",
  "clipper",
  "credits",
] as const satisfies readonly (keyof Messages)[]

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("studio")
  return {
    title: { default: `${t("metaTitle")} · ${site.name}`, template: `%s · ${site.name}` },
    robots: { index: false },
  }
}

/* The studio's frame: a header with the way around, the page and a footer
   (components/studio/studio-shell.tsx). Nothing here reads the session, so
   the frame is part of the static shell and is on screen at once; the
   account in the header and each page stream in behind their own
   boundaries. The proxy has already turned away anyone without a session,
   and every page checks again. The toaster is around all of it, so any
   studio page can say something briefly in the corner. */
export default async function StudioLayout({ children }: LayoutProps<"/[locale]/studio">) {
  const messages = await getMessages()
  return (
    <NextIntlClientProvider messages={pick(messages, STUDIO_PARTS)}>
      <QueryProvider>
        <Toaster>
          <StudioShell
            account={
              <Suspense fallback={<AccountSkeleton />}>
                <Account />
              </Suspense>
            }
          >
            {children}
          </StudioShell>
        </Toaster>
      </QueryProvider>
    </NextIntlClientProvider>
  )
}
