import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { Button } from "@/components/ui/button"

/* A script's address that leads to nothing this creator can read: deleted,
   someone else's and not shared (or no longer shared), or mistyped. The
   page says the same for all of them. */
export default function ScriptNotFound() {
  const t = useTranslations("script.scriptNotFound")
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-pretty text-muted-foreground">{t("body")}</p>
      </div>
      <div>
        <Button render={<Link href="/studio/script/scripts" />} nativeButton={false}>
          {t("back")}
        </Button>
      </div>
    </main>
  )
}
