"use client"

import { useState } from "react"
import Link from "next/link"
import { signInWithPopup, signOut } from "firebase/auth"

import { AppleLogoIcon, WarningCircleIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { getClientAuth, isFirebaseConfigured, provider, type ProviderId } from "@/lib/firebase-client"
import { SESSION_PATH } from "@/lib/sign-in"
import { site } from "@/lib/site"

/* The sign-in block. A button opens Google or Apple in a small window
   through Firebase. When that comes back, the page hands Firebase's ID
   token to the server, which answers with the session cookie
   (app/api/session), and then loads wherever the person was heading.

   Google and Apple are the only ways in: a first sign-in creates the
   account, so there is no separate sign-up. */

function GoogleMark({ className }: { className?: string }) {
  // Google's four-colour G, the one form its brand guidelines allow, so it
  // is the one icon here that does not take the text colour.
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3.01h3.88c2.27-2.09 3.58-5.17 3.58-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A11.99 11.99 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28V6.61H1.28A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.01-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.28 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77Z"
      />
    </svg>
  )
}

const button = "h-11 w-full gap-2.5 text-sm"

/** What to say when a sign-in does not finish. Null for the ordinary case
    of someone closing the window, which needs no comment. */
function explain(code: string): string | null {
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
    case "auth/user-cancelled":
      return null
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in window. Allow pop-ups for this site, then try again."
    case "auth/account-exists-with-different-credential":
      return "This email address already signs in another way. Use the button you used the first time."
    case "auth/network-request-failed":
      return "The sign-in service could not be reached. Check your connection, then try again."
    case "auth/user-disabled":
      return "This account has been turned off. Write to us if you think that is a mistake."
    case "unverified":
      return "This account has no verified email address, so it cannot be used here. Try another account."
    case "not-configured":
      return "Sign-in is not set up on this copy of the site."
    default:
      return "Sign-in was not completed. Choose an account to try again."
  }
}

const legalLink =
  "font-medium text-foreground underline decoration-border underline-offset-4 outline-offset-4 outline-primary transition-colors duration-150 hover:decoration-foreground focus-visible:outline-2"

export function SignInCard({
  returnTo,
}: {
  /** A path on this site, already checked (safeReturnTo). */
  returnTo: string
}) {
  const [busy, setBusy] = useState<ProviderId | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  // Not async up to the window opening: a browser only lets a click open a
  // window if nothing was waited for in between.
  function signIn(id: ProviderId) {
    if (busy) return
    setProblem(null)
    if (!isFirebaseConfigured()) return setProblem(explain("not-configured"))
    setBusy(id)
    const auth = getClientAuth()
    signInWithPopup(auth, provider(id))
      .then(async (result) => {
        const idToken = await result.user.getIdToken()
        const response = await fetch(SESSION_PATH, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idToken }),
        })
        // The cookie is the session now; Firebase in this page is done.
        await signOut(auth).catch(() => {})
        if (!response.ok) {
          const answer = (await response.json().catch(() => null)) as { error?: string } | null
          throw { code: answer?.error ?? "failed" }
        }
        // A page load, not a client navigation: everything the studio
        // renders from here on should see the new cookie.
        window.location.assign(returnTo)
      })
      .catch((error: unknown) => {
        const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : ""
        setProblem(explain(code))
        setBusy(null)
      })
  }

  return (
    <div className="w-full">
      <h1 id="login-title" className="text-3xl leading-[1.1] font-heading font-semibold tracking-tight text-balance sm:text-4xl">
        Sign in to {site.name}
      </h1>
      <p className="mt-4 text-base leading-relaxed text-pretty text-muted-foreground">
        Use your Google or Apple account. It is the same account across WeBuddhist.
      </p>

      <div role="alert">
        {problem ? (
          <p className="mt-6 flex items-start gap-2.5 rounded-lg border bg-muted px-3.5 py-3 text-sm leading-normal">
            <WarningCircleIcon aria-hidden="true" className="mt-px size-4.5 shrink-0 text-destructive" />
            {problem}
          </p>
        ) : null}
      </div>

      <div className="mt-8 flex flex-col gap-3">
        <Button variant="outline" className={button} disabled={busy !== null} onClick={() => signIn("google")}>
          <GoogleMark className="size-4.5" />
          {busy === "google" ? "Waiting for Google…" : "Continue with Google"}
        </Button>
        <Button variant="outline" className={button} disabled={busy !== null} onClick={() => signIn("apple")}>
          {/* Apple's mark sits low in its box; a hair up centres it on the text. */}
          <AppleLogoIcon className="size-4.5 -translate-y-px" />
          {busy === "apple" ? "Waiting for Apple…" : "Continue with Apple"}
        </Button>
      </div>

      <p className="mt-6 text-[0.8125rem] leading-normal text-pretty text-muted-foreground">
        No account yet? Your first sign-in creates one. By continuing you agree to the{" "}
        <Link href="/terms" className={legalLink}>
          Terms of Service
        </Link>{" "}
        and the{" "}
        <Link href="/privacy" className={legalLink}>
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  )
}
