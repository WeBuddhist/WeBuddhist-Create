import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"

import { Logo } from "@/components/home/logo"
import { SignInCard } from "@/components/login/sign-in-card"
import { SignInPicture } from "@/components/login/sign-in-picture"
import { DEFAULT_RETURN_TO, safeReturnTo } from "@/lib/sign-in"
import { site } from "@/lib/site"

export const metadata: Metadata = {
  title: `Sign in · ${site.name}`,
  description: `Sign in to ${site.name} with your Google or Apple account.`,
  robots: { index: false },
}

/* The sign-in page. The sign-in block on the left, and from lg a picture on the right; on a phone the
   block stands alone.

   The block needs ?returnTo, which is request data, so it
   streams in behind a boundary whose fallback is the same block pointed at
   the default destination: nothing moves when the real one arrives. The
   proxy has already sent on anyone who is signed in. */
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main id="content" tabIndex={-1} className="grid flex-1 outline-none lg:grid-cols-2">
      <div className="flex flex-col">
        <header className="flex h-16 shrink-0 items-center px-5 sm:px-8">
          <Link href="/" aria-label={`${site.name} home`} className="outline-offset-4 outline-primary focus-visible:outline-2">
            <Logo />
          </Link>
        </header>

        <section aria-labelledby="login-title" className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
          <div className="w-full max-w-sm">
            <Suspense fallback={<SignInCard returnTo={DEFAULT_RETURN_TO} />}>
              <SignInFromParams searchParams={searchParams} />
            </Suspense>
          </div>
        </section>

        <footer className="shrink-0 px-5 pb-6 text-[0.8125rem] leading-normal text-muted-foreground sm:px-8">
          {site.name} is part of{" "}
          <a
            href="https://webuddhist.com"
            className="font-medium text-foreground underline decoration-border underline-offset-4 outline-offset-4 outline-primary transition-colors duration-150 hover:decoration-foreground focus-visible:outline-2"
          >
            WeBuddhist
          </a>
          .
        </footer>
      </div>

      <SignInPicture />
    </main>
  )
}

async function SignInFromParams({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { returnTo } = await searchParams
  return <SignInCard returnTo={safeReturnTo(returnTo)} />
}
