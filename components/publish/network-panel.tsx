"use client"

import { useFormatter, useTranslations } from "next-intl"

import { WarningCircleIcon } from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { issueText } from "@/components/publish/issue-text"
import { messageOr } from "@/components/publish/message-or"
import { NetworkPreview } from "@/components/publish/network-preview"
import type { MediaView } from "@/lib/media-rules"
import type { Issue, NetworkRules } from "@/lib/publish/types"
import type { AccountView } from "@/lib/social-accounts"
import { cn } from "@/lib/utils"

type Props = {
  rules: NetworkRules
  /** The chosen accounts on this network. */
  accounts: AccountView[]
  /** The post's own text, used unless this network has its own. */
  body: string
  /** This network's own text; null when it uses the post's. */
  override: string | null
  options: Record<string, unknown>
  media: MediaView[]
  issues: Issue[]
  onOverride: (text: string | null) => void
  onOption: (name: string, value: string) => void
}

/* Everything about a post that belongs to one network: how it will look
   there (network-preview.tsx), its own wording if it needs one, the
   settings only it has, and what it objects to. Nothing here names a
   network; it is all driven by the network's rules. The rules' own words
   (a setting's label, its choices, what is wrong) are English; each is
   looked up in the page's language by the network's id and the setting's
   name or the issue's code, and shown as the rules wrote it where there is
   no such message. */
export function NetworkPanel({ rules, accounts, body, override, options, media, issues, onOverride, onOption }: Props) {
  const t = useTranslations("publish.networkPanel")
  const words = useTranslations("publish")
  const format = useFormatter()
  const text = override ?? body
  const count = rules.countText(text)
  const over = count > rules.maxChars
  const id = (name: string) => `${rules.id}-${name}`
  const errors = issues.filter((issue) => issue.level === "error")
  const optionWords = (name: string, part: string, fallback: string) =>
    messageOr(words, `networks.${rules.id}.options.${name}.${part}`, fallback)

  return (
    <div className="flex flex-col gap-5">
      <NetworkPreview rules={rules} account={accounts[0]} text={text} options={options} media={media} />
      {accounts.length > 1 ? (
        <p className="text-xs text-muted-foreground">
          {t("goesTo", {
            accounts: format.list(
              accounts.map((account) => account.displayName),
              { type: "conjunction" },
            ),
          })}
        </p>
      ) : null}

      <FieldGroup className="gap-4">
        {rules.options.map((field) =>
          field.type === "text" ? (
            <Field key={field.name}>
              <FieldLabel htmlFor={id(field.name)}>
                {field.required
                  ? t.rich("required", {
                      label: optionWords(field.name, "label", field.label),
                      note: (chunks) => <span className="font-normal text-muted-foreground">{chunks}</span>,
                    })
                  : optionWords(field.name, "label", field.label)}
              </FieldLabel>
              <Input
                id={id(field.name)}
                value={typeof options[field.name] === "string" ? (options[field.name] as string) : ""}
                onChange={(event) => onOption(field.name, event.target.value)}
                placeholder={field.placeholder ? optionWords(field.name, "placeholder", field.placeholder) : undefined}
                maxLength={field.maxLength}
                required={field.required}
              />
            </Field>
          ) : (
            <Field key={field.name}>
              <FieldLabel htmlFor={id(field.name)}>{optionWords(field.name, "label", field.label)}</FieldLabel>
              <Select
                items={field.choices.map((choice) => ({
                  ...choice,
                  label: optionWords(field.name, `choices.${choice.value}`, choice.label),
                }))}
                value={typeof options[field.name] === "string" ? (options[field.name] as string) : field.default}
                onValueChange={(value) => onOption(field.name, String(value))}
              >
                <SelectTrigger id={id(field.name)} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {field.choices.map((choice) => (
                      <SelectItem key={choice.value} value={choice.value}>
                        {optionWords(field.name, `choices.${choice.value}`, choice.label)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          ),
        )}

        <Field orientation="horizontal">
          <Checkbox id={id("own-text")} checked={override !== null} onCheckedChange={(on) => onOverride(on === true ? body : null)} />
          <FieldLabel htmlFor={id("own-text")} className="font-normal">
            {t("ownText", { name: rules.name })}
          </FieldLabel>
        </Field>
        {override !== null ? (
          <Field data-invalid={over || undefined}>
            <FieldLabel htmlFor={id("text")} className="sr-only">
              {t("textFor", { name: rules.name })}
            </FieldLabel>
            <Textarea
              id={id("text")}
              value={override}
              onChange={(event) => onOverride(event.target.value)}
              rows={5}
              aria-invalid={over || undefined}
              aria-describedby={id("text-count")}
            />
            <FieldDescription id={id("text-count")} className={cn("tabular-nums", over && "font-medium text-destructive")}>
              {t("count", {
                count,
                max: rules.maxChars,
                over: Math.max(0, count - rules.maxChars),
                empty: override.trim() === "" ? "yes" : "no",
              })}
            </FieldDescription>
          </Field>
        ) : null}
      </FieldGroup>

      {issues.length > 0 ? (
        <Alert variant={errors.length > 0 ? "destructive" : "default"}>
          <WarningCircleIcon />
          <AlertTitle>{errors.length > 0 ? t("refused", { name: rules.name }) : t("advice")}</AlertTitle>
          <AlertDescription>
            <ul className="flex flex-col gap-1">
              {issues.map((issue) => (
                <li key={issue.code}>{issueText(words, issue, rules, override?.trim() ? override : body)}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}
