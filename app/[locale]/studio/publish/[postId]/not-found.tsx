import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { Button } from "@/components/ui/button"

/* A post's address that leads to no post of this creator's: deleted, never
   theirs, or mistyped. The page says the same for all three. */
export default function PostNotFound() {
  const t = useTranslations("publish.postNotFound")
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-pretty text-muted-foreground">{t("body")}</p>
      </div>
      <div>
        <Button render={<Link href="/studio/publish/gallery" />} nativeButton={false}>
          {t("toGallery")}
        </Button>
      </div>
    </main>
  )
}
