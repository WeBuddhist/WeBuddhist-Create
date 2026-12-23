"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"

import { DocsNav } from "@/components/docs/docs-nav"
import { ListIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import type { DocsNavNode } from "@/lib/docs"

/* The menu where there is no room for it beside the page: a button in the
   header that slides it in from the left. Following a link closes it. */
export function DocsMenu({ nodes }: { nodes: DocsNavNode[] }) {
  const [open, setOpen] = useState(false)
  const t = useTranslations()

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="outline" size="icon" className="lg:hidden" />}>
        <ListIcon aria-hidden />
        <span className="sr-only">{t("docs.menu.open")}</span>
      </SheetTrigger>
      <SheetContent side="left">
        <SheetHeader>
          <SheetTitle>{t("common.nav.docs")}</SheetTitle>
        </SheetHeader>
        <div className="min-h-0 flex-1 scroll-fade-y overflow-y-auto overscroll-contain px-2 pb-6">
          <DocsNav nodes={nodes} onNavigate={() => setOpen(false)} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
