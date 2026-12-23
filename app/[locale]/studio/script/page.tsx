import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { ScriptChat } from "@/components/script/script-chat"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { isLibraryConfigured, readPassage } from "@/lib/library/search"
import { isModelConfigured } from "@/lib/script/model"
import { parsePassageRef } from "@/lib/script/rules"
import { getScript } from "@/lib/scripts"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("script.writePage")
  return { title: t("metaTitle") }
}

/* The Script tool's front page: a conversation in which each message asks
   for a script, written while you watch (components/script/script-chat.tsx).
   Who is asking and whether this deployment can write come with the
   request, so the conversation streams in behind the frame.

   The page is the studio's column, and fills the screen with the studio's
   footer (`data-fill-screen`, components/studio/studio-shell.tsx). So the
   thread scrolls inside it and the box to ask in stays in view above the
   footer. On a screen too short for a thread the page keeps a least height
   and scrolls as any other.

   `?again=<script>` begins with the request of one of the creator's own
   scripts: where "Try again" on a failed one leads. `?resume=<script>`
   begins with the plan of one of their stories that was planned and not
   written: where "Go on with this story" on its page leads.
   `?passage=<text>.<edition>.<segments>` begins with a passage of the
   WeBuddhist library to build the story on: where "Write a story from
   this" in the Library tool leads. The passage is read from the library
   here, and again when the story is planned; one it will not give is
   said so, and the page opens as usual.

   The thread is the conversation's state in the browser, and nothing else
   remembers it. Coming to this address while on it (the sidebar's
   "Write") is not a new page to Next: the page's dynamic part is fetched
   again and the same component is kept, thread and all. So the conversation
   is keyed to the request that rendered it, and every visit begins empty. */
export default function NewScriptPage({ searchParams }: PageProps<"/[locale]/studio/script">) {
  return (
    <main data-fill-screen className="mx-auto flex min-h-112 w-full max-w-6xl flex-1 flex-col px-5 pt-4 pb-4 sm:px-8">
      <Suspense fallback={<ChatSkeleton />}>
        <NewScript searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function NewScript({ searchParams }: Pick<PageProps<"/[locale]/studio/script">, "searchParams">) {
  const { again, resume, passage: named } = await searchParams
  const user = await requireUser("/studio/script")
  const before = z.uuid().safeParse(again).success ? await getScript(db(), user.id, again as string) : null
  const planned = z.uuid().safeParse(resume).success ? await getScript(db(), user.id, resume as string) : null
  const ref = parsePassageRef(named)
  const passage = ref ? await readPassage(ref) : null
  return (
    <ScriptChat
      key={crypto.randomUUID()}
      modelReady={isModelConfigured()}
      libraryReady={isLibraryConfigured()}
      initialPrompt={before?.prompt ?? ""}
      initialDuration={before?.mine ? before.durationSeconds : undefined}
      resume={planned?.mine ? planned : null}
      passage={passage && { ...passage, key: "p1" }}
      passageMissing={named !== undefined && passage === null}
    />
  )
}

function ChatSkeleton() {
  const t = useTranslations("script.writePage")
  return (
    <div role="status" className="flex flex-1 flex-col justify-center gap-4">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="mx-auto h-8 w-72 max-w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}
