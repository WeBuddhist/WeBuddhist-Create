"use client"

import { useRef, type ReactNode } from "react"
import { useTranslations } from "next-intl"

import { CaretUpDownIcon, SignOutIcon } from "@/components/icons"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { LOGOUT_PATH } from "@/lib/sign-in"

/* The account at the foot of the studio's sidebar is a card: the picture,
   handed in as children by the server (components/studio/account.tsx),
   beside the name and address. It opens a menu above it, as wide as the
   card, with the address in full and the way out.

   Signing out changes something, so it is a form and a POST, which a
   prefetch or a stray visit can never trigger. The form is beside the menu,
   not in it: the menu's items leave the page when it closes, and a form
   that has left the page cannot be sent. */
type Props = {
  name: string | null
  email: string
  /** The picture. */
  children: ReactNode
}

export function AccountMenu({ name, email, children }: Props) {
  const signOut = useRef<HTMLFormElement>(null)
  const t = useTranslations("studio.account")

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("label", { name: name ?? email })}
          className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-md border border-sidebar-border bg-background p-2 text-start outline-offset-2 outline-primary transition-colors duration-150 hover:bg-muted focus-visible:outline-2 data-popup-open:bg-muted dark:bg-sidebar-accent/40"
        >
          {children}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium text-foreground">{name ?? email}</span>
            {name ? <span className="truncate text-xs text-muted-foreground">{email}</span> : null}
          </span>
          <CaretUpDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        {/* Above the card, as wide as it. */}
        <DropdownMenuContent side="top" sideOffset={6} className="w-(--anchor-width)">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex flex-col gap-0.5 px-3 py-2.5">
              <span className="truncate text-sm font-medium text-foreground">{name ?? email}</span>
              {name ? <span className="truncate">{email}</span> : null}
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="mx-0" />
            <DropdownMenuItem className="px-3" onClick={() => signOut.current?.requestSubmit()}>
              <SignOutIcon />
              {t("signOut")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <form ref={signOut} action={LOGOUT_PATH} method="post" hidden />
    </>
  )
}
