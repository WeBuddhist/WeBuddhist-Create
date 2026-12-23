"use client"

import { useId, useState } from "react"
import { useTranslations } from "next-intl"

import { decideRequestAction } from "@/app/[locale]/studio/credits/actions"
import { useBalanceInWords, Used } from "@/components/credits/used"
import { LocalTime } from "@/components/local-time"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { WaitingRequest } from "@/lib/credits"
import { creditsChanged } from "@/lib/credits/changed"
import { DEFAULT_GRANT, MAX_GRANT, MAX_REPLY_LENGTH } from "@/lib/credits/rules"

type Answer = "credits" | "unlimited" | "decline"

/* One request waiting for an admin: who asked, what they have and have
   made, their reason, and the three answers, each with a note the creator
   reads. Once it is answered the page is rendered again without it. */
export function RequestCard({ request }: { request: WaitingRequest }) {
  const t = useTranslations("credits.requestCard")
  const balanceInWords = useBalanceInWords()
  const id = useId()
  const { creator } = request
  const [credits, setCredits] = useState(String(DEFAULT_GRANT))
  const [reply, setReply] = useState("")
  const [answering, setAnswering] = useState<Answer | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const amount = Number(credits)
  const amountFits = Number.isInteger(amount) && amount >= 1 && amount <= MAX_GRANT

  async function answer(how: Answer) {
    setAnswering(how)
    setRefusal(null)
    const note = reply.trim() || undefined
    const result = await decideRequestAction(
      request.id,
      how === "credits"
        ? { approve: true, credits: amount, reply: note }
        : how === "unlimited"
          ? { approve: true, unlimited: true, reply: note }
          : { approve: false, reply: note },
    ).catch(() => ({ ok: false as const, message: t("notSaved") }))
    setAnswering(null)
    if (!result.ok) return setRefusal(result.message)
    // One fewer is waiting: the sidebar's count follows.
    creditsChanged()
  }

  const busy = answering !== null
  return (
    <li className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 className="text-sm font-medium">{creator.name ?? creator.email}</h3>
          {creator.name ? <span className="text-xs text-muted-foreground">{creator.email}</span> : null}
          <LocalTime iso={request.askedAt} className="ms-auto text-xs text-muted-foreground" />
        </div>
        <p className="text-xs text-muted-foreground">
          {t.rich("standing", { balance: balanceInWords(creator), joined: () => <LocalTime iso={creator.joinedAt} /> })}
        </p>
        <p className="text-xs text-muted-foreground">
          <Used creator={creator} />
        </p>
      </div>

      <p className="rounded-md bg-muted/50 p-3 text-sm whitespace-pre-wrap">{request.reason}</p>

      <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        <Field>
          <FieldLabel htmlFor={`${id}-credits`}>{t("credits")}</FieldLabel>
          <Input
            id={`${id}-credits`}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_GRANT}
            step={1}
            value={credits}
            onChange={(event) => setCredits(event.target.value)}
            disabled={busy}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-reply`}>{t("note")}</FieldLabel>
          <Textarea
            id={`${id}-reply`}
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            maxLength={MAX_REPLY_LENGTH}
            rows={2}
            disabled={busy}
            aria-describedby={`${id}-reply-about`}
          />
          <FieldDescription id={`${id}-reply-about`}>{t("noteHelp")}</FieldDescription>
        </Field>
      </div>

      <FieldError>{refusal}</FieldError>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={busy || !amountFits} onClick={() => void answer("credits")}>
          {answering === "credits" ? <Spinner data-icon="inline-start" /> : null}
          {amountFits ? t("add", { count: amount }) : t("addNone")}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void answer("unlimited")}>
          {answering === "unlimited" ? <Spinner data-icon="inline-start" /> : null}
          {t("lift")}
        </Button>
        <Button type="button" variant="ghost" className="ms-auto" disabled={busy} onClick={() => void answer("decline")}>
          {answering === "decline" ? <Spinner data-icon="inline-start" /> : null}
          {t("decline")}
        </Button>
      </div>
    </li>
  )
}
