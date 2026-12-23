"use client"

import { useTranslations } from "next-intl"

import { ErrorScreen } from "@/components/error-screen"
import { site } from "@/lib/site"

/* A studio page that could not be rendered, say because the database did
   not answer. It replaces the page only: the studio's frame and menu stay,
   so there is still a way to somewhere else. */
export default function StudioError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("common.error")
  return <ErrorScreen error={error} retry={retry} back={{ href: site.studioHref, label: t("studioHome") }} />
}
