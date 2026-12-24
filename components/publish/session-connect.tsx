"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { useMutation } from "@tanstack/react-query"
import { signInWithPopup, signOut } from "firebase/auth"

import { PlugsIcon, WarningCircleIcon } from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { connectedMessage } from "@/components/publish/connected-toast"
import { connectOfferedAction, linkByConfirmingAction } from "@/app/[locale]/studio/publish/accounts/actions"
import { getClientAuth, isFirebaseConfigured, provider, type ProviderId } from "@/lib/firebase-client"
import type { Choice } from "@/lib/publish/session-connect"
import { networkName } from "@/lib/publish/registry"

/* Connecting a network that takes the studio's own sign-in as its own
   (ConnectInfo of kind "session"). The creator was signed in there as
   they signed in here, so the page arrives knowing the places they may
   post to: OfferedPlaces lists the ones not connected yet, all ticked,
   and one button connects them.

   LinkByConfirming is for the creator that did not happen for (the
   network did not know them when they signed in, or was not answering).
   One button opens the Google or Apple window they signed in here with;
   the token it comes back with goes to the server, and the page comes
   back with their places listed. */

function Refusal({ message }: { message: string }) {
  const t = useTranslations("publish.accountsManager")
  return (
    <Alert variant="destructive" role="alert">
      <WarningCircleIcon />
      <AlertTitle>{t("notConnected")}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

export function OfferedPlaces({ network, choices }: { network: string; choices: Choice[] }) {
  const t = useTranslations("publish.accountsManager")
  const connected = useTranslations("publish.connectedToast")
  // What the creator unticked: a place that turns up later starts ticked like the rest.
  const [left, setLeft] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const picked = choices.filter((choice) => !left.has(choice.externalId)).map((choice) => choice.externalId)

  const connect = useMutation({
    mutationFn: async () => {
      const result = await connectOfferedAction(network, picked)
      if (!result.ok) throw new Error(result.message)
    },
    onMutate: () => setError(null),
    onSuccess: () => toast.add(connectedMessage(connected, networkName(network))),
    onError: (failure) => setError(failure.message),
  })

  const toggle = (id: string, on: boolean) =>
    setLeft((current) => {
      const next = new Set(current)
      if (on) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        connect.mutate()
      }}
    >
      <p className="text-sm font-medium">{t("chooseSpaces")}</p>
      <ul className="flex flex-col gap-2">
        {choices.map((choice) => {
          const id = `${network}-space-${choice.externalId}`
          return (
            <li key={choice.externalId} className="flex items-center gap-3 bg-muted/50 p-3">
              <Checkbox id={id} checked={!left.has(choice.externalId)} onCheckedChange={(on) => toggle(choice.externalId, on === true)} />
              <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <Avatar className="size-8">
                  {choice.avatarUrl ? <AvatarImage src={choice.avatarUrl} alt="" /> : null}
                  <AvatarFallback>{choice.displayName.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{choice.displayName}</span>
                  {choice.handle ? <span className="truncate text-xs text-muted-foreground">{choice.handle}</span> : null}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      <div>
        <Button type="submit" disabled={connect.isPending || picked.length === 0}>
          {connect.isPending ? <Spinner data-icon="inline-start" /> : <PlugsIcon data-icon="inline-start" />}
          {t("connectChosen", { count: picked.length })}
        </Button>
      </div>
      {error ? <Refusal message={error} /> : null}
    </form>
  )
}

export type Signer = { provider: ProviderId; email: string }

export function LinkByConfirming({ network, signer, label }: { network: string; signer: Signer; label: string }) {
  const t = useTranslations("publish.accountsManager")
  const [error, setError] = useState<string | null>(null)

  const confirm = useMutation({
    mutationFn: async () => {
      if (!isFirebaseConfigured()) throw new Error(t("signInNotSetUp"))
      const auth = getClientAuth()
      let idToken: string
      try {
        const result = await signInWithPopup(auth, provider(signer.provider, signer.email))
        idToken = await result.user.getIdToken()
      } catch (failure) {
        const code = typeof failure === "object" && failure !== null && "code" in failure ? String(failure.code) : ""
        if (["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"].includes(code)) return
        throw new Error(t(code === "auth/popup-blocked" ? "popupBlocked" : "signInFailed"))
      } finally {
        // The token has done its work; the page holds no sign-in of its own.
        await signOut(auth).catch(() => {})
      }
      const answer = await linkByConfirmingAction(network, idToken)
      if (!answer.ok) throw new Error(answer.message)
    },
    onMutate: () => setError(null),
    onError: (failure) => setError(failure.message),
  })

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button disabled={confirm.isPending} onClick={() => confirm.mutate()}>
          {confirm.isPending ? <Spinner data-icon="inline-start" /> : <PlugsIcon data-icon="inline-start" />}
          {confirm.isPending ? t("confirming") : label}
        </Button>
      </div>
      {error ? <Refusal message={error} /> : null}
    </div>
  )
}
