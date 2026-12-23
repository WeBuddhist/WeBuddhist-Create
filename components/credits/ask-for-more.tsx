"use client"

import { useId, useState } from "react"
import { useTranslations } from "next-intl"

import { askForMoreAction } from "@/app/[locale]/studio/credits/actions"
import { PaperPlaneTiltIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { MAX_REASON_LENGTH } from "@/lib/credits/rules"

/* Where a creator who is running low asks the team for more credits, with
   the reason the team decides on. Once it is sent the page is rendered
   again and shows the request waiting in this form's place. */
export function AskForMore() {
  const t = useTranslations("credits.askForMore")
  const id = useId()
  const [reason, setReason] = useState("")
  const [sending, setSending] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)

  async function send() {
    setSending(true)
    setRefusal(null)
    const result = await askForMoreAction(reason).catch(() => ({ ok: false as const, message: t("failed") }))
    setSending(false)
    if (!result.ok) setRefusal(result.message)
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
    >
      <Field data-invalid={refusal ? true : undefined}>
        <FieldLabel htmlFor={id}>{t("label")}</FieldLabel>
        <Textarea
          id={id}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={MAX_REASON_LENGTH}
          rows={4}
          className="min-h-24"
          placeholder={t("placeholder")}
          aria-invalid={refusal ? true : undefined}
          aria-describedby={`${id}-about`}
          disabled={sending}
          required
        />
        <FieldDescription id={`${id}-about`}>{t("help")}</FieldDescription>
        <FieldError>{refusal}</FieldError>
      </Field>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={sending || !reason.trim()}>
          {sending ? <Spinner data-icon="inline-start" /> : <PaperPlaneTiltIcon data-icon="inline-start" />}
          {t("submit")}
        </Button>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {t("length", { used: reason.length, most: MAX_REASON_LENGTH })}
        </span>
      </div>
    </form>
  )
}
