import { Suspense } from "react"
import Link from "next/link"
import { ArrowRightIcon, LightbulbFilamentIcon } from "@phosphor-icons/react/dist/ssr"

import { Skeleton } from "@/components/ui/skeleton"
import { DESK_ROWS, PublishDesk, PublishDeskSkeleton } from "@/components/studio/publish-desk"
import { ConnectBanner, PublishingBanner, PublishStatusSkeleton } from "@/components/studio/publish-status"
import { STORY_COVERS, STORY_ROWS, StoryDesk, StoryDeskSkeleton } from "@/components/studio/story-desk"
import { studioTools, type StudioTool } from "@/components/studio/tools"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listPosts, scheduleSummary } from "@/lib/posts"
import { listDirectory, listScripts } from "@/lib/scripts"
import { listStorybooks } from "@/lib/storybooks"
import { availableNetworks } from "@/lib/publish/adapters"
import { allRules } from "@/lib/publish/registry"
import { legal, site } from "@/lib/site"
import { listAccounts } from "@/lib/social-accounts"
import { cn } from "@/lib/utils"

/* The last cell of the tools grid opens an email to whoever answers for
   the studio, with the subject and a prompt already in place. */
const suggestHref = `mailto:${legal.email}?${new URLSearchParams({
  subject: `${site.name}: a feature I would like`,
  body: "The tool I keep wishing for:\n\nWhat it would save me:\n\n",
})
  .toString()
  .replaceAll("+", "%20")}`

/* The studio's home: where Publish stands, the four tools and which of
   them can be opened, then the desk with the posts in hand, and the stories. */
export default function StudioPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-10 sm:px-8">
      <div className="flex flex-col gap-2">
        {/* The session is request data, so the greeting streams in behind a boundary. */}
        <Suspense fallback={<Skeleton className="h-8 w-64" />}>
          <Greeting />
        </Suspense>
        <p className="text-sm text-muted-foreground">
          Find a passage in the WeBuddhist library, write a story from it, and publish it to every network.
        </p>
      </div>

      {/* Whose accounts, and what is scheduled, come with the request too. */}
      <Suspense fallback={<PublishStatusSkeleton />}>
        <PublishStatus />
      </Suspense>

      <ul className="grid grid-cols-1 gap-px border bg-border sm:grid-cols-2 lg:grid-cols-3">
        {studioTools.map((tool) => (
          <li key={tool.id}>{tool.href ? <OpenTool tool={tool} href={tool.href} /> : <ComingTool tool={tool} />}</li>
        ))}
        {/* After the four tools, a cell that asks for the fifth: a dashed outline inside the grid's own lines,
            the shape of a tool that is not there yet. It takes the rest of its row, a whole row in two columns
            and two cells in three, so the grid has no empty cell. */}
        <li className="bg-background p-2 sm:col-span-2">
          <a
            href={suggestHref}
            className="group flex h-full flex-col gap-2 border border-dashed border-muted-foreground/40 p-3 -outline-offset-2 outline-primary hover:border-primary/60 hover:bg-muted/50 focus-visible:outline-2"
          >
            <LightbulbFilamentIcon className="size-5 text-primary" />
            <span className="text-sm font-medium">What should the fifth tool be?</span>
            <span className="text-sm leading-relaxed text-pretty text-muted-foreground">
              A tool you keep wishing for, a step that still takes too long, a network we are missing. Tell us and we will build what
              creators ask for most.
            </span>
            <span className="mt-auto flex items-center gap-1 pt-2 text-sm font-medium text-primary">
              Suggest a feature
              <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </a>
        </li>
      </ul>

      <Suspense fallback={<PublishDeskSkeleton />}>
        <Desk />
      </Suspense>

      <section aria-labelledby="home-stories" className="flex flex-col gap-4">
        <h2 id="home-stories" className="text-base font-heading font-semibold tracking-tight">
          Stories
        </h2>
        <Suspense fallback={<StoryDeskSkeleton />}>
          <Stories />
        </Suspense>
      </section>
    </main>
  )
}

const cell = "flex h-full flex-col gap-2 bg-background p-5"

/* A tool that can be opened: the whole cell is its link. */
function OpenTool({ tool, href }: { tool: StudioTool; href: string }) {
  return (
    <Link href={href} className={cn(cell, "group -outline-offset-2 outline-primary hover:bg-muted/50 focus-visible:outline-2")}>
      <tool.icon aria-hidden className="size-5 text-primary" />
      <span className="text-sm font-medium">{tool.title}</span>
      <span className="text-sm leading-relaxed text-pretty text-muted-foreground">{tool.description}</span>
      <span className="mt-auto flex items-center gap-1 pt-2 text-sm font-medium text-primary">
        Open
        <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  )
}

/** A tool that is not built yet, said to be coming. */
function ComingTool({ tool }: { tool: StudioTool }) {
  return (
    <div className={cn(cell, "opacity-70")}>
      <tool.icon aria-hidden className="size-5 text-primary" />
      <span className="flex items-center gap-2 text-sm font-medium">
        {tool.title}
        <span className="text-xs font-normal text-muted-foreground">Coming soon</span>
      </span>
      <span className="text-sm leading-relaxed text-pretty text-muted-foreground">{tool.description}</span>
    </div>
  )
}

async function Greeting() {
  const user = await requireUser(site.studioHref)
  const first = user.name?.trim().split(/\s+/)[0]
  return <h1 className="text-2xl font-heading font-semibold tracking-tight">{first ? `Welcome, ${first}` : "Welcome"}</h1>
}

/* The banner for Publish. With no account connected, it asks for one and
   shows the networks this person can connect; the accounts page would
   list the same ones. If none is open here, every network is shown: the
   page explains itself. */
async function PublishStatus() {
  const user = await requireUser(site.studioHref)
  const accounts = await listAccounts(db(), user.id)
  if (accounts.length === 0) {
    const open = availableNetworks()
    return <ConnectBanner networks={open.length > 0 ? open : allRules.map((rules) => rules.id)} />
  }
  return <PublishingBanner accounts={accounts} schedule={await scheduleSummary(db(), user.id)} />
}

/* The story desk: the latest of the creator's scripts and storybooks, and
   what others have lately shared to the directory. */
async function Stories() {
  const user = await requireUser(site.studioHref)
  const [scripts, storybooks, directory] = await Promise.all([
    listScripts(db(), user.id, STORY_ROWS),
    listStorybooks(db(), user.id),
    listDirectory(db(), { limit: STORY_ROWS }),
  ])
  return <StoryDesk scripts={scripts} storybooks={storybooks.slice(0, STORY_COVERS)} directory={directory} />
}

/* The desk: a few of what is scheduled, in draft, and in need of attention.
   Before anything is connected or written there is nothing to put on it,
   and the banner above is already asking for an account. */
async function Desk() {
  const user = await requireUser(site.studioHref)
  const [scheduled, drafts, attention] = await Promise.all([
    listPosts(db(), user.id, "scheduled", DESK_ROWS),
    listPosts(db(), user.id, "drafts", DESK_ROWS),
    listPosts(db(), user.id, "failed", DESK_ROWS),
  ])
  if (scheduled.length + drafts.length + attention.length === 0 && (await listAccounts(db(), user.id)).length === 0) return null
  return <PublishDesk scheduled={scheduled} drafts={drafts} attention={attention} />
}
