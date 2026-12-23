import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { PlusIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"

/* To the blank composer. A plain link: opening it writes nothing, and a
   draft is only made once there is something in it to keep
   (components/publish/composer.tsx). */
export function NewPostButton() {
  const t = useTranslations("publish.newPostButton")
  return (
    <Button render={<Link href="/studio/publish" />} nativeButton={false}>
      <PlusIcon data-icon="inline-start" />
      {t("label")}
    </Button>
  )
}
