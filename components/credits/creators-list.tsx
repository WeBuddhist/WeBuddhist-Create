"use client"

import { useState } from "react"

import { grantCreditsAction, setUnlimitedAction } from "@/app/studio/credits/actions"
import { balanceInWords, Used } from "@/components/credits/used"
import { MagnifyingGlassIcon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import type { CreatorView } from "@/lib/credits"
import { creditsChanged } from "@/lib/credits/changed"
import { creditsInWords, MAX_GRANT, NO_LIMIT_NAME } from "@/lib/credits/rules"

/* Everyone who has signed in, for an admin to add credits to, take some
   back from, or lift the limit for, without waiting to be asked. The box
   above narrows the list by name or address. */
export function CreatorsList({ creators }: { creators: CreatorView[] }) {
  const [looking, setLooking] = useState("")
  const wanted = looking.trim().toLowerCase()
  const shown = wanted
    ? creators.filter((creator) => creator.email.toLowerCase().includes(wanted) || creator.name?.toLowerCase().includes(wanted))
    : creators

  return (
    <div className="flex flex-col gap-3">
      <div className="relative max-w-sm">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={looking}
          onChange={(event) => setLooking(event.target.value)}
          placeholder="Find by name or address"
          aria-label="Find a creator by name or address"
          className="ps-8"
        />
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody by that name or address.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {shown.map((creator) => (
            <Creator key={creator.id} creator={creator} />
          ))}
        </ul>
      )}
    </div>
  )
}

function Creator({ creator }: { creator: CreatorView }) {
  const [credits, setCredits] = useState("")
  const [doing, setDoing] = useState<"credits" | "limit" | null>(null)
  const amount = Number(credits)
  const amountFits = credits.trim() !== "" && Number.isInteger(amount) && amount !== 0 && Math.abs(amount) <= MAX_GRANT
  const who = creator.name ?? creator.email

  async function run(what: "credits" | "limit", work: () => Promise<{ ok: true } | { ok: false; message: string }>, done: string) {
    setDoing(what)
    const result = await work().catch(() => ({ ok: false as const, message: "That could not be saved. Try again." }))
    setDoing(null)
    if (!result.ok) return toast.add({ type: "error", title: "Not changed", description: result.message })
    toast.add({ type: "success", title: done })
    if (what === "credits") setCredits("")
    // The admin's own row in the sidebar may be the one that changed.
    creditsChanged()
  }

  const busy = doing !== null
  return (
    <li className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-sm font-medium">{who}</span>
          {creator.admin ? (
            <Badge variant="secondary">Admin</Badge>
          ) : creator.lifted ? (
            <Badge variant="secondary">{NO_LIMIT_NAME}</Badge>
          ) : null}
          <span className="text-xs text-muted-foreground tabular-nums">
            {creator.admin || creator.lifted ? `${creditsInWords(creator.credits)} underneath` : balanceInWords(creator)}
          </span>
        </div>
        {creator.name ? <span className="truncate text-xs text-muted-foreground">{creator.email}</span> : null}
        <span className="text-xs text-muted-foreground">
          <Used creator={creator} />
        </span>
      </div>

      <form
        className="flex shrink-0 flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (!amountFits) return
          void run(
            "credits",
            () => grantCreditsAction(creator.id, amount),
            amount > 0 ? `${creditsInWords(amount)} added for ${who}` : `${creditsInWords(-amount)} taken back from ${who}`,
          )
        }}
      >
        <Input
          type="number"
          inputMode="numeric"
          min={-MAX_GRANT}
          max={MAX_GRANT}
          step={1}
          value={credits}
          onChange={(event) => setCredits(event.target.value)}
          placeholder="100"
          aria-label={`Credits to add for ${who}; below zero takes some back`}
          className="w-20"
          disabled={busy}
        />
        <Button type="submit" variant="outline" disabled={busy || !amountFits}>
          {doing === "credits" ? <Spinner data-icon="inline-start" /> : null}
          {amountFits && amount < 0 ? "Take back" : "Add"}
        </Button>
        {creator.admin ? null : (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void run(
                "limit",
                () => setUnlimitedAction(creator.id, !creator.lifted),
                creator.lifted ? `${who} has a limit again` : `${who} has no limit now: ${NO_LIMIT_NAME}`,
              )
            }
          >
            {doing === "limit" ? <Spinner data-icon="inline-start" /> : null}
            {creator.lifted ? "Put the limit back" : "Lift the limit"}
          </Button>
        )}
      </form>
    </li>
  )
}
