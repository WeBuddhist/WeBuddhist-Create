import type { Metadata } from "next"
import { Suspense } from "react"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { ScriptChat } from "@/components/script/script-chat"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { isLibraryConfigured } from "@/lib/library/search"
import { chosenModel, listModelKeys } from "@/lib/model-keys"
import { isModelConfigured, studioModelName } from "@/lib/script/model"
import { modelName, PROVIDER_IDS, type ModelOption } from "@/lib/script/providers"
import { getScript } from "@/lib/scripts"

export const metadata: Metadata = { title: "New script" }

/* The Script tool's front page: a conversation in which each message asks
   for a script, written while you watch (components/script/script-chat.tsx).
   Who is asking, whether this deployment can write, and what the creator
   writes with (the studio's model, or a service they brought a key for)
   come with the request, so the conversation streams in behind the frame.

   The page is as wide as the studio's header (components/studio/studio-shell.tsx),
   so the thread starts under the logo and ends under the last button.
   It is one screen tall, less that header above it, whose height is
   --studio-header. So the thread scrolls inside it and the box to ask in
   stays at the foot of the screen. On a screen too short for a thread the
   page keeps a least height and scrolls as any other.

   `?again=<script>` begins with the request of one of the creator's own
   scripts: where "Try again" on a failed one leads.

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
  const { again } = await searchParams
  const user = await requireUser("/studio/script")
  const [before, keys, choice] = await Promise.all([
    z.uuid().safeParse(again).success ? getScript(db(), user.id, again as string) : null,
    listModelKeys(db(), user.id),
    chosenModel(db(), user.id),
  ])
  const options: ModelOption[] = PROVIDER_IDS.map((provider) => ({
    provider,
    keyHint: keys.find((key) => key.provider === provider)?.hint ?? null,
  }))
  return (
    <ScriptChat
      key={crypto.randomUUID()}
      modelReady={isModelConfigured()}
      studioModel={studioName()}
      options={options}
      initialChoice={choice}
      libraryReady={isLibraryConfigured()}
      initialPrompt={before?.prompt ?? ""}
      initialDuration={before?.mine ? before.durationSeconds : undefined}
    />
  )
}

/** What the studio's model is called on the page. A setting that cannot be read leaves the page saying no model is set up, so a name is still given. */
function studioName() {
  try {
    return modelName(studioModelName())
  } catch {
    return "The studio's model"
  }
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
