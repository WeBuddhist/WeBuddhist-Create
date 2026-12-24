"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { useMutation } from "@tanstack/react-query"
import { signInWithPopup, signOut } from "firebase/auth"

import { PlugsIcon, WarningCircleIcon } from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { connectedMessage } from "@/components/publish/connected-toast"
import { connectOfferedAction, linkByConfirmingAction } from "@/app/[locale]/studio/publish/accounts/actions"
import { getClientAuth, isFirebaseConfigured, provider, type ProviderId } from "@/lib/firebase-client"
import type { Choice } from "@/lib/publish/session-connect"
import { networkName } from "@/lib/publish/registry"

/* A network that takes the studio's own sign-in as its own (ConnectInfo
   of kind "session"). The creator was signed in there as they signed in
   here, and every place they may post to was connected by itself, so
   there is usually nothing to do. OfferedPlaces lists the places they
   disconnected, each with a button that connects it again.

   LinkByConfirming is for the creator the network did not sign in (it
   did not know them when they signed in here, or was not answering).
   One button opens the Google or Apple window they signed in here with;
   the token it comes back with goes to the server, and the page comes
   back with their places connected. */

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
  const [error, setError] = useState<string | null>(null)

  const connect = useMutation({
    mutationFn: async (id: string) => {
      const result = await connectOfferedAction(network, [id])
      if (!result.ok) throw new Error(result.message)
    },
    onMutate: () => setError(null),
    onSuccess: () => toast.add(connectedMessage(connected, networkName(network))),
    onError: (failure) => setError(failure.message),
  })

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-xs font-medium text-muted-foreground">{t("disconnectedSpaces")}</h3>
      <ul className="flex flex-col gap-2">
        {choices.map((choice) => {
          const busy = connect.isPending && connect.variables === choice.externalId
          return (
            <li key={choice.externalId} className="flex items-center gap-3 border border-dashed p-3">
              <Avatar className="size-9 opacity-60">
                {choice.avatarUrl ? <AvatarImage src={choice.avatarUrl} alt="" /> : null}
                <AvatarFallback>{choice.displayName.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{choice.displayName}</span>
                {choice.handle ? <span className="truncate text-xs text-muted-foreground">@{choice.handle}</span> : null}
              </span>
              <Button variant="outline" size="sm" disabled={connect.isPending} onClick={() => connect.mutate(choice.externalId)}>
                {busy ? <Spinner data-icon="inline-start" /> : <PlugsIcon data-icon="inline-start" />}
                {t("submit")}
              </Button>
            </li>
          )
        })}
      </ul>
      {error ? <Refusal message={error} /> : null}
    </div>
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
