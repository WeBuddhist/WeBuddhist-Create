import { cn } from "cn"
import { useTranslations } from "next-intl"

import { SpinnerIcon } from "@/components/icons"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  const t = useTranslations("common.status")
  return (
    <SpinnerIcon data-slot="spinner" role="status" aria-label={t("loading")} className={cn("size-4 animate-spin", className)} {...props} />
  )
}

export { Spinner }
