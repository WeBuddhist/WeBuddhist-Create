import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"
import { PenNibIcon, TextAlignLeftIcon } from "@phosphor-icons/react/dist/ssr"

import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { ListSkeleton, ScriptList } from "@/components/script/script-list"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listScripts } from "@/lib/scripts"

export const metadata: Metadata = { title: "My scripts" }

/* A creator's own scripts, the newest first: finished ones, one still
   being written, and those that failed (kept so the request is not lost).
   Whose they are comes with the request, so the list streams in. */
export default function MyScriptsPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <h1 className="text-2xl font-heading font-semibold tracking-tight">My scripts</h1>
      <Suspense fallback={<ListSkeleton />}>
        <MyScripts />
      </Suspense>
    </main>
  )
}

async function MyScripts() {
  const user = await requireUser("/studio/script/scripts")
  const scripts = await listScripts(db(), user.id)
  if (scripts.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TextAlignLeftIcon />
          </EmptyMedia>
          <EmptyTitle>No scripts yet</EmptyTitle>
          <EmptyDescription>
            Say what a script should be about and how long it should run. Every script you write is kept here.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button render={<Link href="/studio/script" />} nativeButton={false}>
            <PenNibIcon data-icon="inline-start" />
            Write a script
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return <ScriptList scripts={scripts} />
}
