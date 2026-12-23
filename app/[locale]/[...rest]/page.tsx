import { notFound } from "next/navigation"

/* Any address no page has. Without this the root layout's language would
   not reach the "page not found" screen: Next looks for that screen above
   app/[locale], where there is nothing. Sending every unknown address
   here shows app/[locale]/not-found.tsx, in the reader's language. */
export default function UnknownPage() {
  notFound()
}
