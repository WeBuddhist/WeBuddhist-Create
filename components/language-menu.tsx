"use client"

import { useTransition } from "react"
import { useLocale, useTranslations } from "next-intl"

import { CaretDownIcon, GlobeIcon } from "@/components/icons"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { isLocale, localeNames, locales, splitLocale } from "@/i18n/locales"
import { useRouter } from "@/i18n/navigation"
import { cn } from "@/lib/utils"

/* The language the studio is read in: a globe and the language's own name,
   opening a list of every language by its own name. Each name is written in
   its own script and never translated, so someone who reads only Hindi
   finds हिन्दी whatever language the page is in, and the globe says what
   the button is to someone who cannot read the page at all.

   Choosing one shows the same page in that language, at its address
   (i18n/routing.ts); the choice is remembered. Whatever the page was asked
   with after the "?" comes along.

   `compact` is for a header on a phone: the globe alone until `sm`. */
type Props = {
  className?: string
  compact?: boolean
  /** Which way the list opens: up from the foot of the sidebar. */
  side?: "top" | "bottom"
  align?: "start" | "end"
}

export function LanguageMenu({ className, compact = false, side = "bottom", align = "end" }: Props) {
  const t = useTranslations("common.language")
  const locale = useLocale()
  const router = useRouter()
  const [changing, startChange] = useTransition()

  function change(next: unknown) {
    if (!isLocale(next) || next === locale) return
    // The address is read when it is needed and not while rendering. It is
    // request data: read in the render (usePathname, useSearchParams), it
    // would hold this menu, and on a page whose address has an id in it the
    // whole page, back behind a boundary.
    const { pathname } = splitLocale(window.location.pathname)
    startChange(() => router.replace(`${pathname}${window.location.search}`, { locale: next, scroll: false }))
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${t("label")}: ${localeNames[locale]}`}
        title={t("choose")}
        className={cn(
          "flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-sm opacity-80 outline-offset-2 outline-current transition-opacity duration-150 hover:opacity-100 focus-visible:outline-2 data-popup-open:bg-current/10 data-popup-open:opacity-100",
          changing && "opacity-50",
          className,
        )}
      >
        <GlobeIcon aria-hidden className="size-4 shrink-0" />
        {/* Each name in its own language, for the reader's voice and the browser's choice of glyphs. */}
        <span lang={locale} className={cn("whitespace-nowrap", compact && "max-sm:sr-only")}>
          {localeNames[locale]}
        </span>
        <CaretDownIcon aria-hidden className={cn("size-3 shrink-0 opacity-70", compact && "max-sm:hidden")} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align={align} sideOffset={6} className="w-44">
        <DropdownMenuRadioGroup value={locale} onValueChange={change} aria-label={t("choose")}>
          {locales.map((choice) => (
            <DropdownMenuRadioItem key={choice} value={choice} lang={choice} className="px-3 text-sm">
              {localeNames[choice]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
