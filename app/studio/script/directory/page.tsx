import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"

import { PenNibIcon, UsersThreeIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { ListSkeleton, ScriptList } from "@/components/script/script-list"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listDirectory, listDirectoryTags } from "@/lib/scripts"
import { tidyTags } from "@/lib/script/rules"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Script directory" }

const DIRECTORY = "/studio/script/directory"

/* The scripts creators have shared, the latest first, or those under one
   tag. It is for signed-in creators, like the rest of the studio. The
   heading belongs to the static shell; which tag was asked for, and what
   is shared today, come with the request, so the rest streams in. */
export default function DirectoryPage({ searchParams }: PageProps<"/studio/script/directory">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">Directory</h1>
        <p className="text-sm text-pretty text-muted-foreground">
          Scripts other creators have shared. Open one to read it with its sources, or use it as a starting point for your own.
        </p>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <Directory searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function Directory({ searchParams }: Pick<PageProps<"/studio/script/directory">, "searchParams">) {
  const { tag } = await searchParams
  await requireUser(DIRECTORY)
  // A tag in the address is spelled the way tags are kept, so "Patience" finds "patience".
  const [current] = tidyTags(typeof tag === "string" ? [tag] : [])
  const [tags, scripts] = await Promise.all([listDirectoryTags(db()), listDirectory(db(), { tag: current })])

  if (tags.length === 0) {
    return (
      <Empty className="rounded-lg border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UsersThreeIcon />
          </EmptyMedia>
          <EmptyTitle>Nothing has been shared yet</EmptyTitle>
          <EmptyDescription>
            When a creator shares a script, it appears here. Yours can be the first: open one of your scripts and choose Share.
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

  // The tag asked for is shown even when it is not among the most used, so the page says what it is filtered by.
  const shown = current && !tags.some((item) => item.tag === current) ? [...tags, { tag: current, count: scripts.length }] : tags
  return (
    <>
      <nav aria-label="Tags" className="flex flex-wrap gap-1.5">
        <TagLink href={DIRECTORY} current={!current}>
          All
        </TagLink>
        {shown.map((item) => (
          <TagLink key={item.tag} href={`${DIRECTORY}?tag=${encodeURIComponent(item.tag)}`} current={item.tag === current}>
            {item.tag}
            <span className="ms-1.5 tabular-nums opacity-70">
              {item.count}
              <span className="sr-only"> {item.count === 1 ? "script" : "scripts"}</span>
            </span>
          </TagLink>
        ))}
      </nav>
      {scripts.length === 0 ? (
        <Empty className="rounded-lg border">
          <EmptyHeader>
            <EmptyTitle>No shared script is tagged “{current}”</EmptyTitle>
            <EmptyDescription>It may have been taken out of the directory, or its tags may have changed.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" render={<Link href={DIRECTORY} />} nativeButton={false}>
              See every shared script
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ScriptList directory scripts={scripts} />
      )}
    </>
  )
}

function TagLink({ href, current, children }: { href: string; current: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={current ? "true" : undefined}
      className={cn(
        "rounded-md border px-2.5 py-1 text-xs text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2",
        "aria-[current=true]:border-primary aria-[current=true]:bg-primary/10 aria-[current=true]:font-medium aria-[current=true]:text-primary",
      )}
    >
      {children}
    </Link>
  )
}
