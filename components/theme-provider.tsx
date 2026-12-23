"use client"

import type { ReactNode } from "react"
import { ThemeProvider as NextThemesProvider } from "next-themes"

/* Light or dark, as the `.dark` class on <html> (app/globals.css). The
   choice is light until someone picks one in a header
   (components/studio/appearance.tsx); a pick is kept in localStorage and
   holds on every page, the home page and sign-in included. A script in
   <head> sets the class before the first paint, so a dark page never
   flashes light. Nothing animates while the class changes: every colour
   would otherwise ease over at its own pace.

   That script only has work to do in the HTML the server sends. A change
   of language (components/language-menu.tsx) builds this provider again
   in the browser, where a script React creates never runs and React says
   so in the console; there it is marked as data, which React leaves
   alone. The class is put back by the provider itself. */
const inBrowser = typeof window !== "undefined"

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
      scriptProps={inBrowser ? { type: "application/json" } : undefined}
    >
      {children}
    </NextThemesProvider>
  )
}
