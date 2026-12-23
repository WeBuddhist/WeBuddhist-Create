import { createNavigation } from "next-intl/navigation"

import { routing } from "./routing"

/* Links and navigation that keep the reader in their language. Every page
   and component takes these from here and not from next/link or
   next/navigation: an address is written once, without a language
   ("/studio/publish"), and comes out in the reader's
   ("/hi/studio/publish"). `redirect` wants the language named; in a Server
   Action use redirectTo (i18n/server.ts), which finds it. */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing)
