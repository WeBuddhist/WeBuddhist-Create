"use client"

import { useState, type ReactNode } from "react"
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query"

import { creditsChanged } from "@/lib/credits/changed"

/* One query client per browser tab, for the studio's client-side reads
   (a post's progress) and writes (the composer's buttons).

   Much of what the studio is asked to do takes credits, so when anything
   asked of it settles, what the sidebar shows of the creator's credits is
   read again (lib/credits/changed.ts). */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
        mutationCache: new MutationCache({ onSettled: () => creditsChanged() }),
      }),
  )
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
