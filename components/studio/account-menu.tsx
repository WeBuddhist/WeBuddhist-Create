"use client"

import { useRef, type ReactNode } from "react"
import { SignOutIcon } from "@phosphor-icons/react"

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

/* The account in the studio's header is a button, and all it shows is the
   picture, handed in as children by the server
   (components/studio/account.tsx). It opens a menu that says who is signed
   in, by name and address, and has the way out.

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

  return (
    <>
      <DropdownMenu>
        {/* The picture says nothing to a screen reader, so the button names whose account it is. */}
        <DropdownMenuTrigger
          aria-label={`Account: ${name ?? email}`}
          className="flex shrink-0 cursor-pointer p-1 outline-offset-2 outline-primary transition-colors duration-150 hover:bg-muted focus-visible:outline-2 data-popup-open:bg-muted"
        >
          {children}
        </DropdownMenuTrigger>
        {/* Under the button's right edge, as wide as the name and address need, up to a point. */}
        <DropdownMenuContent align="end" className="w-auto max-w-72 min-w-48">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex flex-col gap-0.5 px-3 py-2.5">
              <span className="truncate text-sm font-medium text-foreground">{name ?? email}</span>
              {name ? <span className="truncate">{email}</span> : null}
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="mx-0" />
            <DropdownMenuItem className="px-3" onClick={() => signOut.current?.requestSubmit()}>
              <SignOutIcon />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <form ref={signOut} action={LOGOUT_PATH} method="post" hidden />
    </>
  )
}
