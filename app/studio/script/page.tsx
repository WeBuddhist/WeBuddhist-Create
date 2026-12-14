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
   Who is asking, and whether this deployment can write, come with the
   request, so the conversation streams in behind the frame.

   The page is one screen tall, less the studio's header above it (4rem),
   so the thread scrolls inside it and the box to ask in stays at its foot.
   That foot is kept clear of the dock, which floats over the bottom of
   every studio page and holds this tool's links (components/studio/dock.tsx;
   --studio-dock is its height, app/globals.css). On a screen too short for
   a thread the page keeps a least height and scrolls as any other.

   `?again=<script>` begins with the request of one of the creator's own
   scripts: where "Try again" on a failed one leads. */
export default function NewScriptPage({ searchParams }: PageProps<"/studio/script">) {
  return (
    <main className="mx-auto flex h-[calc(100dvh-4rem)] min-h-112 w-full max-w-3xl flex-col px-5 pt-4 pb-[calc(var(--studio-dock)+0.75rem)] sm:px-8">
      <Suspense fallback={<ChatSkeleton />}>
        <NewScript searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function NewScript({ searchParams }: Pick<PageProps<"/studio/script">, "searchParams">) {
  const { again } = await searchParams
  const user = await requireUser("/studio/script")
  const before = z.uuid().safeParse(again).success ? await getScript(db(), user.id, again as string) : null
  return (
    <ScriptChat
      modelReady={isModelConfigured()}
      libraryReady={isLibraryConfigured()}
      initialPrompt={before?.prompt ?? ""}
      initialDuration={before?.mine ? before.durationSeconds : undefined}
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
