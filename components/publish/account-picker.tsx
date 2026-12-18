"use client"

import Link from "next/link"
import { PlugsIcon } from "@phosphor-icons/react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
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
   but cannot be ticked. Under the list, the networks not connected yet are
   named, with the way to connect them. */
export function AccountPicker({ accounts, connectable, selected, onToggle }: Props) {
  const missing = connectable.filter((network) => !accounts.some((account) => account.network === network))
  return (
    <FieldSet>
      <FieldLegend variant="label">Publish to</FieldLegend>
      {accounts.length === 0 ? (
        <Empty className="border">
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
          {missing.length > 0 ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span aria-hidden className="flex items-center gap-1.5">
                {missing.map((network) => (
                  <NetworkIcon key={network} network={network} muted />
                ))}
              </span>
              <span>
                Also on {list(missing.map(networkName))}?{" "}
                <Link
                  href="/studio/publish/accounts"
                  className="font-medium text-primary underline-offset-2 outline-primary hover:underline focus-visible:outline-2"
                >
                  Connect {missing.length === 1 ? "it" : "them"} in Accounts
                </Link>
              </span>
            </p>
          ) : null}
        </FieldGroup>
      )}
    </FieldSet>
  )
}

/** "Instagram", "Instagram or Threads", "Instagram, Facebook or Threads". */
function list(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`
}
