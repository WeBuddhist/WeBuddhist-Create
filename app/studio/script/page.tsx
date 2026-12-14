import type { Metadata } from "next"
import { Suspense } from "react"
import { z } from "zod"

import { Skeleton } from "@/components/ui/skeleton"
import { GenerateForm } from "@/components/script/generate-form"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { isLibraryConfigured } from "@/lib/library/search"
import { isModelConfigured } from "@/lib/script/model"
import { getScript } from "@/lib/scripts"

export const metadata: Metadata = { title: "New script" }

/* The Script tool's front page: say what the script is about and how long
   it should be, and it is written while you watch. The heading belongs to
   the static shell; who is asking, and whether this deployment can write,
   come with the request, so the form streams in.

   `?again=<script>` begins with the request of one of the creator's own
   scripts: where "Try again" on a failed one leads. */
export default function NewScriptPage({ searchParams }: PageProps<"/studio/script">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">New script</h1>
        <p className="text-sm text-pretty text-muted-foreground">
          The script is written for speaking, at the length you choose. Where it draws on a text in the WeBuddhist library, the passage is
          kept beside it, so you can check every quotation.
        </p>
      </div>
      <Suspense fallback={<FormSkeleton />}>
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
    <GenerateForm
      modelReady={isModelConfigured()}
      libraryReady={isLibraryConfigured()}
      initialPrompt={before?.prompt ?? ""}
      initialDuration={before?.mine ? before.durationSeconds : undefined}
    />
  )
}

function FormSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">Loading the form</span>
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-8 w-36" />
    </div>
  )
}
