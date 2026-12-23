"use client"

import { useFormatter, useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { PlugsIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { NetworkIcon } from "@/components/publish/network-icon"
import { networkName } from "@/lib/publish/registry"
import type { AccountView } from "@/lib/social-accounts"

type Props = {
  accounts: AccountView[]
  /** The networks this deployment can connect. Those with no account here are offered under the list. */
  connectable: string[]
  /** The ids of the accounts ticked. */
  selected: ReadonlySet<string>
  onToggle: (id: string, on: boolean) => void
}

/* Which of the creator's accounts a post goes to. With none connected it
   says where to connect one; an account whose sign-in has lapsed is listed
   but cannot be ticked. Under the list, as the field's helper text and
   apart from the accounts so it does not read as one of them, the
   networks not connected yet are named, with the way to connect one:
   "Instagram", "Instagram or Threads", "Instagram, Facebook or Threads",
   joined as the page's language joins a list. */
export function AccountPicker({ accounts, connectable, selected, onToggle }: Props) {
  const t = useTranslations("publish.accountPicker")
  const format = useFormatter()
  const missing = connectable.filter((network) => !accounts.some((account) => account.network === network))
  return (
    <FieldSet>
      <FieldLegend variant="label">{t("legend")}</FieldLegend>
      {accounts.length === 0 ? (
        <Empty className="rounded-lg border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PlugsIcon />
            </EmptyMedia>
            <EmptyTitle>{t("empty.title")}</EmptyTitle>
            <EmptyDescription>{t("empty.body")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link href="/studio/publish/accounts" />} nativeButton={false}>
              <PlugsIcon data-icon="inline-start" />
              {t("connect")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <FieldGroup className="gap-3">
          {accounts.map((account) => {
            const id = `account-${account.id}`
            const usable = account.status === "active"
            return (
              <Field key={account.id} orientation="horizontal" data-disabled={!usable || undefined}>
                <Checkbox
                  id={id}
                  checked={usable && selected.has(account.id)}
                  onCheckedChange={(on) => onToggle(account.id, on === true)}
                  disabled={!usable}
                />
                <FieldLabel htmlFor={id} className="font-normal">
                  <span className="font-medium">{account.displayName}</span>
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <NetworkIcon network={account.network} muted={!usable} />
                    {[networkName(account.network), account.handle ? `@${account.handle}` : null, usable ? null : t("needsReconnecting")]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </FieldLabel>
              </Field>
            )
          })}
        </FieldGroup>
      )}
      {accounts.length > 0 && missing.length > 0 ? (
        <FieldDescription>
          {t.rich("alsoOn", {
            networks: format.list(missing.map(networkName), { type: "disjunction" }),
            link: (chunks) => <Link href="/studio/publish/accounts">{chunks}</Link>,
          })}
        </FieldDescription>
      ) : null}
    </FieldSet>
  )
}
