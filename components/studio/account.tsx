import { AccountMenu } from "@/components/studio/account-menu"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Skeleton } from "@/components/ui/skeleton"
import { requireUser } from "@/lib/auth"
import { site } from "@/lib/site"

/* Who is signed in, for the studio's header: their picture, or their
   initials when they have none. It reads the session, so the shell renders
   it inside a <Suspense> boundary with the skeleton below as the fallback.
   It is also the button that opens the account's menu, where the name, the
   address and the way out are (components/studio/account-menu.tsx). */

function initials(name: string | null, email: string) {
  const words = (name ?? email).trim().split(/\s+/)
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase()
}

export async function Account() {
  const user = await requireUser(site.studioHref)
  return (
    <AccountMenu name={user.name} email={user.email}>
      <Avatar>
        {user.picture ? <AvatarImage src={user.picture} alt="" /> : null}
        <AvatarFallback className="text-xs">{initials(user.name, user.email)}</AvatarFallback>
      </Avatar>
    </AccountMenu>
  )
}

/* The button's padding, so the picture does not move when the account arrives. */
export function AccountSkeleton() {
  return (
    <div className="shrink-0 p-1">
      <Skeleton className="size-8 rounded-full" />
    </div>
  )
}
