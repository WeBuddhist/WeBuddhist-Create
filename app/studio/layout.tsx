import type { Metadata } from "next"
import { Suspense } from "react"

import { QueryProvider } from "@/components/query-provider"
import { Account, AccountSkeleton } from "@/components/studio/account"
import { StudioShell } from "@/components/studio/studio-shell"
import { Toaster } from "@/components/ui/toast"
import { site } from "@/lib/site"

export const metadata: Metadata = {
  title: { default: `Studio · ${site.name}`, template: `%s · ${site.name}` },
  robots: { index: false },
}

/* The studio's frame: a header with the way around, the page and a footer
   (components/studio/studio-shell.tsx). Nothing here reads the session, so
   the frame is part of the static shell and is on screen at once; the
   account in the header and each page stream in behind their own
   boundaries. The proxy has already turned away anyone without a session,
   and every page checks again. The toaster is around all of it, so any
   studio page can say something briefly in the corner. */
export default function StudioLayout({ children }: LayoutProps<"/studio">) {
  return (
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
  )
}
