"use client"

import { useEffect } from "react"
import Link from "next/link"

import { ArrowClockwiseIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"

type Props = {
  /** What was thrown. From a Server Component it carries no detail, only a `digest` that matches the server's log. */
  error: unknown
  /** Fetches and renders the failed part again. */
  retry: () => void
  /** Somewhere that still works. */
  back: { href: string; label: string }
  /** Set to "content" where nothing around this already is what "Skip to content" lands on. */
  id?: string
}

/* What a page shows when it could not be rendered: what happened in plain
   words, the way to try again, and a way out. The `error.tsx` files hand
   their props straight to this. */
export function ErrorScreen({ error, retry, back, id }: Props) {
  useEffect(() => {
    console.error(error)
  }, [error])

  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null

  return (
    <main id={id} tabIndex={-1} className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 outline-none sm:px-8">
      {/* An alert: the page changed under the reader without their asking. */}
      <div role="alert" className="flex flex-col gap-1">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">This page did not load</h1>
        <p className="text-sm text-pretty text-muted-foreground">
          Something went wrong while getting it ready. Trying again is often enough; if it keeps happening, tell the team what you were
          doing.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => retry()}>
          <ArrowClockwiseIcon data-icon="inline-start" />
          Try again
        </Button>
        <Button variant="outline" render={<Link href={back.href} />} nativeButton={false}>
          {back.label}
        </Button>
      </div>
      {digest ? (
        <p className="text-xs text-muted-foreground">
          Reference for the team: <code className="font-mono text-foreground">{digest}</code>
        </p>
      ) : null}
    </main>
  )
}
