"use client"

import { useState } from "react"
import { useFormatter, useTranslations } from "next-intl"
import { useMutation } from "@tanstack/react-query"

import { ArrowSquareOutIcon, PlugsIcon, WarningCircleIcon } from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { connectedMessage } from "@/components/publish/connected-toast"
import { messageOr } from "@/components/publish/message-or"
import { NetworkIcon } from "@/components/publish/network-icon"
import { LinkByConfirming, OfferedPlaces, type Signer } from "@/components/publish/session-connect"
import { connectWithCredentialsAction, disconnectAccountAction } from "@/app/[locale]/studio/publish/accounts/actions"
import { getRules, networkName } from "@/lib/publish/registry"
import type { ConnectInfo } from "@/lib/publish/types"
import type { Choice } from "@/lib/publish/session-connect"
import type { AccountView } from "@/lib/social-accounts"

export type ConnectableNetwork = { id: string; name: string; connect: ConnectInfo }

type Props = {
  accounts: AccountView[]
  /** Networks this person can connect here. */
  networks: ConnectableNetwork[]
  /** Networks the studio knows but that are not open here yet. */
  comingSoon: string[]
  /** For each network that took this person's sign-in as its own when
      they signed in: the places they may post to there but disconnected,
      which is usually none. A network with no entry did not sign them
      in, and offers the way to have it do so. */
  offers: Record<string, Choice[]>
  /** How this person signed in, for a network that takes that sign-in as
      its own; null when the studio cannot open their window again. */
  signer: Signer | null
}

/** Where "connect" leads for a network with its own sign-in page. A plain
    link: the route is not a page and must not be prefetched. */
const startHref = (network: string) => `/api/connect/${network}/start`

/* One card per network. A network with an account shows the account where
   its way in would be, so a card never offers to connect what is already
   connected. The way in comes back beside an account only where that
   account can be mended no other way (a new app password, or confirming
   the studio's own sign-in again). A network that takes the studio's own
   sign-in has no way in to press: the places the creator may post to
   were connected as they signed in, and only one they disconnected is
   listed under the rest, to be connected again.

   What a network says about connecting (its ConnectInfo: the explanation,
   a field's label and help) is English in lib/publish. It is looked up in
   the page's language by the network's id (publish.networks.<id>), and
   shown as the network wrote it where there is no such message. */
export function AccountsManager({ accounts, networks, comingSoon, offers, signer }: Props) {
  const t = useTranslations("publish.accountsManager")
  const problems = useTranslations("publish.connectProblems")
  const words = useTranslations("publish")
  const format = useFormatter()
  // An account whose network is no longer open here still gets a card, so it can be disconnected.
  const closed = [...new Set(accounts.map((account) => account.network))].filter((id) => !networks.some((network) => network.id === id))
  const cards: { id: string; name: string; connect: ConnectInfo | null }[] = [
    ...networks,
    ...closed.map((id) => ({ id, name: networkName(id), connect: null })),
  ]

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {cards.map(({ id, name, connect }) => {
          const own = accounts.filter((account) => account.network === id)
          const mendable = connect?.kind !== "oauth" && own.some((account) => account.status === "needs_reauth")
          const offered = Object.hasOwn(offers, id) ? offers[id] : null
          return (
            <li key={id} className="flex flex-col gap-4 rounded-lg border p-4">
              <div className="flex flex-col gap-1">
                <h2 className="flex items-center gap-2 text-sm font-medium">
                  <NetworkIcon network={id} />
                  {name}
                </h2>
                {connect ? (
                  <p className="max-w-prose text-sm text-pretty text-muted-foreground">
                    {messageOr(words, `networks.${id}.intro`, connect.intro)}
                  </p>
                ) : null}
              </div>
              {own.length > 0 ? (
                <ul aria-label={t("connectedOn", { name })} className="flex flex-col gap-2">
                  {own.map((account) => (
                    <AccountRow key={account.id} account={account} connect={connect} />
                  ))}
                </ul>
              ) : null}
              {!connect ? null : connect.kind === "session" ? (
                <>
                  {offered && offered.length > 0 ? <OfferedPlaces network={id} choices={offered} /> : null}
                  {offered && offered.length === 0 && own.length === 0 ? (
                    <div className="flex flex-col items-start gap-3">
                      <p className="max-w-prose text-sm text-pretty">{problems("no_spaces")}</p>
                      <Button variant="outline" render={<a href={connect.home} target="_blank" rel="noreferrer" />} nativeButton={false}>
                        {t("open", { name })}
                        <ArrowSquareOutIcon data-icon="inline-end" />
                      </Button>
                    </div>
                  ) : null}
                  {(offered || own.length > 0) && !mendable ? null : signer ? (
                    <LinkByConfirming network={id} signer={signer} label={t("connect", { name })} />
                  ) : (
                    <p className="text-sm text-muted-foreground">{t("signInAgainFirst")}</p>
                  )}
                </>
              ) : own.length > 0 && !mendable ? null : connect.kind === "credentials" ? (
                <CredentialsForm network={id} connect={connect} />
              ) : (
                <div>
                  <Button render={<a href={startHref(id)} />} nativeButton={false}>
                    <PlugsIcon data-icon="inline-start" />
                    {t("connect", { name })}
                  </Button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {comingSoon.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("notOpen", { networks: format.list(comingSoon, { type: "conjunction", style: "narrow" }) })}
        </p>
      ) : null}
    </div>
  )
}

/** A connected account, inside its network's card: the card has already said which network. */
function AccountRow({ account, connect }: { account: AccountView; connect: ConnectInfo | null }) {
  const t = useTranslations("publish.accountsManager")
  const [error, setError] = useState<string | null>(null)
  const disconnect = useMutation({
    mutationFn: async () => {
      const result = await disconnectAccountAction(account.id)
      if (!result.ok) throw new Error(result.message)
    },
    onError: (failure) => setError(failure.message),
  })
  const broken = account.status === "needs_reauth"
  // Why the network turned the sign-in away is the network's own answer, kept as it was stored.
  const reason = account.statusReason ?? t("noLongerAccepted")

  return (
    <li className="flex flex-col gap-2 bg-muted/50 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar className="size-9">
          {account.avatarUrl ? <AvatarImage src={account.avatarUrl} alt="" /> : null}
          <AvatarFallback>{account.displayName.slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
            <span className="truncate">{account.displayName}</span>
            {broken ? <Badge variant="destructive">{t("needsReconnecting")}</Badge> : null}
          </span>
          {account.handle ? <span className="truncate text-xs text-muted-foreground">@{account.handle}</span> : null}
        </div>
        <div className="flex items-center gap-2">
          {account.profileUrl ? (
            <Button
              variant="ghost"
              size="sm"
              render={<a href={account.profileUrl} target="_blank" rel="noreferrer" />}
              nativeButton={false}
            >
              {t("view")}
              <ArrowSquareOutIcon data-icon="inline-end" />
            </Button>
          ) : null}
          {broken && connect?.kind === "oauth" ? (
            <Button size="sm" render={<a href={startHref(account.network)} />} nativeButton={false}>
              {t("reconnect")}
            </Button>
          ) : null}
          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="outline" size="sm" disabled={disconnect.isPending} />}>
              {disconnect.isPending ? <Spinner data-icon="inline-start" /> : null}
              {t("disconnect")}
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("disconnectTitle", { name: account.displayName })}</AlertDialogTitle>
                <AlertDialogDescription>
                  {getRules(account.network)?.forgetsOnDisconnect
                    ? t("disconnectForgets", { network: networkName(account.network) })
                    : t("disconnectSignOut")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("keep")}</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={() => disconnect.mutate()}>
                  {t("disconnect")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
      {broken ? (
        <p className="text-xs text-destructive">
          {connect?.kind === "credentials"
            ? t("connectAgainBelow", { reason })
            : connect?.kind === "session"
              ? t("confirmAgainBelow", { reason })
              : reason}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  )
}

function CredentialsForm({ network, connect }: { network: string; connect: Extract<ConnectInfo, { kind: "credentials" }> }) {
  const t = useTranslations("publish.accountsManager")
  const words = useTranslations("publish")
  const connected = useTranslations("publish.connectedToast")
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const submit = useMutation({
    mutationFn: async () => {
      const result = await connectWithCredentialsAction(network, values)
      if (!result.ok) throw new Error(result.message)
    },
    onMutate: () => setError(null),
    onError: (failure) => setError(failure.message),
    onSuccess: () => {
      // The password has done its work; do not keep it on the page.
      setValues({})
      toast.add(connectedMessage(connected, networkName(network)))
    },
  })

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        submit.mutate()
      }}
    >
      <FieldGroup className="gap-4 sm:grid sm:grid-cols-2">
        {connect.fields.map((field) => {
          const id = `${network}-${field.name}`
          return (
            <Field key={field.name}>
              <FieldLabel htmlFor={id}>{messageOr(words, `networks.${network}.fields.${field.name}.label`, field.label)}</FieldLabel>
              <Input
                id={id}
                name={field.name}
                type={field.type}
                value={values[field.name] ?? ""}
                onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                placeholder={field.placeholder}
                required
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                // A password made for this app, not the account's own: keep managers from offering the wrong one.
                autoComplete={field.type === "password" ? "off" : "username"}
                aria-describedby={field.help ? `${id}-help` : undefined}
              />
              {field.help ? (
                <FieldDescription id={`${id}-help`}>
                  {messageOr(words, `networks.${network}.fields.${field.name}.help`, field.help)}
                </FieldDescription>
              ) : null}
            </Field>
          )
        })}
      </FieldGroup>
      {error ? (
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertTitle>{t("notConnected")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={submit.isPending}>
          {submit.isPending ? <Spinner data-icon="inline-start" /> : <PlugsIcon data-icon="inline-start" />}
          {t("submit")}
        </Button>
        {connect.helpUrl ? (
          <a
            href={connect.helpUrl.href}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 outline-offset-4 outline-primary hover:underline focus-visible:outline-2"
          >
            {messageOr(words, `networks.${network}.helpUrl`, connect.helpUrl.label)}
            <ArrowSquareOutIcon className="size-4" />
          </a>
        ) : null}
      </div>
    </form>
  )
}
