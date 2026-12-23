"use client"

import { useTranslations } from "next-intl"

import { ErrorScreen } from "@/components/error-screen"

/* For anything outside the studio's own boundary (app/[locale]/studio/error.tsx):
   the home page, the sign-in page, and the studio's frame itself. */
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("common.error")
  return <ErrorScreen id="content" error={error} retry={retry} back={{ href: "/", label: t("goHome") }} />
}
