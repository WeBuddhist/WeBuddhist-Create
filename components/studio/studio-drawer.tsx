"use client"

import { useState, type ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { LogoMark } from "@/components/home/logo"
import { ListIcon } from "@/components/icons"
import { StudioSidebar } from "@/components/studio/studio-sidebar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { site } from "@/lib/site"

/* Below `lg` the sidebar does not fit beside the page, so the studio has a
   slim bar along the top instead: a button that opens the sidebar as a
   drawer from the left, and the name, which leads home. Following any link
   in the drawer closes it. */
export function StudioDrawer({ account }: { account: ReactNode }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const t = useTranslations("studio.drawer")

  return (
    <div className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur-sm sm:px-5 lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger render={<Button variant="ghost" size="icon" aria-label={t("open")} />}>
          <ListIcon className="size-5" />
        </SheetTrigger>
        <SheetContent side="left" className="w-72 max-w-[85vw] bg-sidebar text-sm data-[side=left]:sm:max-w-72">
          <SheetTitle className="sr-only">{t("title")}</SheetTitle>
          <StudioSidebar account={account} onNavigate={close} />
        </SheetContent>
      </Sheet>
      <Link
        href={site.studioHref}
        className="flex items-center gap-2 text-sm font-semibold outline-offset-4 outline-primary focus-visible:outline-2"
      >
        <LogoMark className="size-7" />
        {site.name}
      </Link>
    </div>
  )
}
