import type { Metadata } from "next"
import { Suspense } from "react"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { ScriptChat } from "@/components/script/script-chat"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { isLibraryConfigured } from "@/lib/library/search"
import { isModelConfigured } from "@/lib/script/model"
import { getScript } from "@/lib/scripts"

export const metadata: Metadata = { title: "New script" }

/* The Script tool's front page: a conversation in which each message asks
   for a script, written while you watch (components/script/script-chat.tsx).
   Who is asking and whether this deployment can write come with the
   request, so the conversation streams in behind the frame.

   The page is as wide as the studio's header (components/studio/studio-shell.tsx),
   so the thread starts under the logo and ends under the last button.
   It is one screen tall, less that header above it, whose height is
   --studio-header. So the thread scrolls inside it and the box to ask in
   stays at the foot of the screen. On a screen too short for a thread the
   page keeps a least height and scrolls as any other.

   `?again=<script>` begins with the request of one of the creator's own
   scripts: where "Try again" on a failed one leads. `?resume=<script>`
   begins with the plan of one of their stories that was planned and not
   written: where "Go on with this story" on its page leads.

   The thread is the conversation's state in the browser, and nothing else
   remembers it. Coming to this address while on it (the Script menu's
   "Write") is not a new page to Next: the page's dynamic part is fetched
   again and the same component is kept, thread and all. So the conversation
   is keyed to the request that rendered it, and every visit begins empty. */
export default function NewScriptPage({ searchParams }: PageProps<"/studio/script">) {
  return (
    <main className="mx-auto flex h-[calc(100dvh-var(--studio-header))] min-h-112 w-full max-w-6xl flex-col px-5 pt-4 pb-4 sm:px-8">
      <Suspense fallback={<ChatSkeleton />}>
        <NewScript searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function NewScript({ searchParams }: Pick<PageProps<"/studio/script">, "searchParams">) {
  const { again, resume } = await searchParams
  const user = await requireUser("/studio/script")
  const before = z.uuid().safeParse(again).success ? await getScript(db(), user.id, again as string) : null
  const planned = z.uuid().safeParse(resume).success ? await getScript(db(), user.id, resume as string) : null
  return (
    <ScriptChat
      key={crypto.randomUUID()}
      modelReady={isModelConfigured()}
      libraryReady={isLibraryConfigured()}
      initialPrompt={before?.prompt ?? ""}
      initialDuration={before?.mine ? before.durationSeconds : undefined}
      resume={planned?.mine ? planned : null}
    />
  )
}

function ChatSkeleton() {
  return (
    <div role="status" className="flex flex-1 flex-col justify-center gap-4">
      <span className="sr-only">Loading the page</span>
      <Skeleton className="mx-auto h-8 w-72 max-w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}
