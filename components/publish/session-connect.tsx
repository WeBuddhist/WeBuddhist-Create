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
import { beginSessionConnectAction, finishSessionConnectAction } from "@/app/[locale]/studio/publish/accounts/actions"
import { getClientAuth, isFirebaseConfigured, provider, type ProviderId } from "@/lib/firebase-client"
import type { Choice } from "@/lib/publish/session-connect"
import { networkName } from "@/lib/publish/registry"

/* Connecting a network that takes the studio's own sign-in as its own
   (ConnectInfo of kind "session"). One button opens the Google or Apple
   window the creator signed in here with; the token it comes back with
   goes to the server, which answers with the places the creator may post
   to. They tick the ones to connect and press Connect. */

export type Signer = { provider: ProviderId; email: string }

export function SessionConnect({ network, signer, label }: { network: string; signer: Signer; label: string }) {
  const t = useTranslations("publish.accountsManager")
  const connected = useTranslations("publish.connectedToast")
  const [choices, setChoices] = useState<Choice[] | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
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
        if (["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"].includes(code)) return null
        throw new Error(t(code === "auth/popup-blocked" ? "popupBlocked" : "signInFailed"))
      } finally {
        // The token has done its work; the page holds no sign-in of its own.
        await signOut(auth).catch(() => {})
      }
      const answer = await beginSessionConnectAction(network, idToken)
      if (!answer.ok) throw new Error(answer.message)
      return answer.choices
    },
    onMutate: () => setError(null),
    onSuccess: (found) => {
      if (!found) return
      setChoices(found)
      setPicked(new Set(found.map((choice) => choice.externalId)))
    },
    onError: (failure) => setError(failure.message),
  })

  const finish = useMutation({
    mutationFn: async () => {
      const result = await finishSessionConnectAction(network, [...picked])
      if (!result.ok) throw new Error(result.message)
    },
    onMutate: () => setError(null),
    onSuccess: () => {
      setChoices(null)
      toast.add(connectedMessage(connected, networkName(network)))
    },
    onError: (failure) => setError(failure.message),
  })

  const toggle = (id: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  return (
    <div className="flex flex-col gap-4">
      {choices ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            finish.mutate()
          }}
        >
          <p className="text-sm font-medium">{t("chooseSpaces")}</p>
          <ul className="flex flex-col gap-2">
            {choices.map((choice) => {
              const id = `${network}-space-${choice.externalId}`
              return (
                <li key={choice.externalId} className="flex items-center gap-3 bg-muted/50 p-3">
                  <Checkbox
                    id={id}
                    checked={picked.has(choice.externalId)}
                    onCheckedChange={(on) => toggle(choice.externalId, on === true)}
                  />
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
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={finish.isPending || picked.size === 0}>
              {finish.isPending ? <Spinner data-icon="inline-start" /> : <PlugsIcon data-icon="inline-start" />}
              {t("connectChosen", { count: picked.size })}
            </Button>
            <Button type="button" variant="ghost" disabled={finish.isPending} onClick={() => setChoices(null)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <Button disabled={confirm.isPending} onClick={() => confirm.mutate()}>
            {confirm.isPending ? <Spinner data-icon="inline-start" /> : <PlugsIcon data-icon="inline-start" />}
            {confirm.isPending ? t("confirming") : label}
          </Button>
        </div>
      )}
      {error ? (
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertTitle>{t("notConnected")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}
