import Link from "next/link"

import { Button } from "@/components/ui/button"

/* A script's address that leads to nothing this creator can read: deleted,
   someone else's and not shared (or no longer shared), or mistyped. The
   page says the same for all of them. */
export default function ScriptNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">This script is not here</h1>
        <p className="text-sm text-pretty text-muted-foreground">
          It may have been deleted, its author may have stopped sharing it, or the link may not be complete.
        </p>
      </div>
      <div>
        <Button render={<Link href="/studio/script/scripts" />} nativeButton={false}>
          Go to my scripts
        </Button>
      </div>
    </main>
  )
}
