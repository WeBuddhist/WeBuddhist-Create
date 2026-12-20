import { AccountMenu } from "@/components/studio/account-menu"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Skeleton } from "@/components/ui/skeleton"
import { requireUser } from "@/lib/auth"
import { site } from "@/lib/site"

/* Who is signed in, for the foot of the studio's sidebar: their picture,
   or their initials when they have none, beside their name. It reads the session, so the shell renders
   it inside a <Suspense> boundary with the skeleton below as the fallback.
   It is also the button that opens the account's menu, where the way out
   is (components/studio/account-menu.tsx). */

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

/* The card's shape, so nothing moves when the account arrives. */
export function AccountSkeleton() {
  return (
    <div className="flex items-center gap-3 rounded-md border border-sidebar-border p-2">
      <Skeleton className="size-8 shrink-0 rounded-full" />
      {/* The name's line and the address's, each at its full height (components/studio/account-menu.tsx). */}
      <div className="flex flex-1 flex-col">
        <div className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-24" />
        </div>
        <div className="flex h-4 items-center">
          <Skeleton className="h-3 w-32" />
        </div>
      </div>
    </div>
  )
}
