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

/* The studio's frame: a header, the page, a footer, and the dock floating
   over the foot of them (components/studio/studio-shell.tsx). Nothing here
   reads the session, so the frame is part of the static shell and is on
   screen at once; the account in the header and each page stream in behind
   their own boundaries. The proxy has already turned away anyone without a
   session, and every page checks again. The toaster is around all of it, so
   any studio page can say something briefly in the corner, and it says it
   above the dock, never over it. */
export default function StudioLayout({ children }: LayoutProps<"/studio">) {
  return (
    <QueryProvider>
      <Toaster className="bottom-(--studio-dock)">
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
