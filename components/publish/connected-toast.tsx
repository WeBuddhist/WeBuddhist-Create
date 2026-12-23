"use client"

import { useEffect, useRef } from "react"
import { useTranslations } from "next-intl"

import { useToastManager } from "@/components/ui/toast"

/** The toast's own words: useTranslations("publish.connectedToast"). */
type Words = ReturnType<typeof useTranslations<"publish.connectedToast">>

/** What the studio says when an account has just been connected, in the words `t` has. */
export const connectedMessage = (t: Words, name: string) =>
  ({ type: "success", title: t("title", { name }), description: t("description") }) as const

/* Says, once, that a visit to a network's sign-in page ended well, then
   takes the note out of the address so a reload does not say it again.
   It asks the toaster above it directly (the hook, not the shared `toast`),
   because this runs as the page appears and the shared one only reaches a
   toaster that is already listening. */
export function ConnectedToast({ name }: { name: string }) {
  const { add } = useToastManager()
  const t = useTranslations("publish.connectedToast")
  const said = useRef(false)

  useEffect(() => {
    if (said.current) return
    said.current = true
    add(connectedMessage(t, name))
    const url = new URL(window.location.href)
    url.searchParams.delete("connected")
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`)
  }, [add, name, t])

  return null
}
