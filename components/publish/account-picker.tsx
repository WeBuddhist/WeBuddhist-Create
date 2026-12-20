"use client"

import Link from "next/link"

import { PlugsIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { NetworkIcon } from "@/components/publish/network-icon"
import { networkName } from "@/lib/publish/registry"
import type { AccountView } from "@/lib/social-accounts"

/** "Instagram", "Instagram or Threads", "Instagram, Facebook or Threads". */
const networks = new Intl.ListFormat("en", { type: "disjunction" })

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
   networks not connected yet are named, with the way to connect one. */
export function AccountPicker({ accounts, connectable, selected, onToggle }: Props) {
  const missing = connectable.filter((network) => !accounts.some((account) => account.network === network))
  return (
    <FieldSet>
      <FieldLegend variant="label">Publish to</FieldLegend>
      {accounts.length === 0 ? (
        <Empty className="rounded-lg border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PlugsIcon />
            </EmptyMedia>
            <EmptyTitle>Connect an account to get started</EmptyTitle>
            <EmptyDescription>
              The studio publishes to your own social accounts. Connect one and it appears here to choose. What you write is saved as a
              draft meanwhile.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link href="/studio/publish/accounts" />} nativeButton={false}>
              <PlugsIcon data-icon="inline-start" />
              Connect an account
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
                    {networkName(account.network)}
                    {account.handle ? ` · @${account.handle}` : ""}
                    {usable ? "" : " · needs reconnecting"}
                  </span>
                </FieldLabel>
              </Field>
            )
          })}
        </FieldGroup>
      )}
      {accounts.length > 0 && missing.length > 0 ? (
        <FieldDescription>
          Also on {networks.format(missing.map(networkName))}? <Link href="/studio/publish/accounts">Connect an account</Link>
        </FieldDescription>
      ) : null}
    </FieldSet>
  )
}
