import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"

import { FilmSlateIcon, PenNibIcon, TextAlignLeftIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { ListSkeleton, ScriptList } from "@/components/script/script-list"
import { HowItWorks, type Step } from "@/components/studio/how-it-works"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listScripts } from "@/lib/scripts"

export const metadata: Metadata = { title: "My scripts" }

/* What this page is for, shown until the first story is written. */
const STEPS: Step[] = [
  { icon: PenNibIcon, title: "Write a story", line: "On the Write page: say what it is about, who it is for, and how long it should run." },
  {
    icon: TextAlignLeftIcon,
    title: "Come back to it here",
    line: "Read it with its sources, revise it with your notes, or edit it yourself.",
  },
  {
    icon: FilmSlateIcon,
    title: "Take it further",
    line: "Give it characters, a storyboard and a voice, make a storybook, or share it with other creators.",
  },
]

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
      <HowItWorks tool="script" id="how-scripts-work" heading="Every story you write is kept here" steps={STEPS}>
        <Button render={<Link href="/studio/script" />} nativeButton={false}>
          <PenNibIcon data-icon="inline-start" />
          Write a script
        </Button>
      </HowItWorks>
    )
  }
  return <ScriptList scripts={scripts} />
}
