import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"

import { Skeleton } from "@/components/ui/skeleton"
import { AttentionMenu } from "@/components/studio/attention-menu"
import { DESK_ROWS, PublishDesk, PublishDeskSkeleton } from "@/components/studio/publish-desk"
import { ConnectBanner, PublishingBanner, PublishStatusSkeleton } from "@/components/studio/publish-status"
import { STORY_COVERS, STORY_ROWS, StoryDesk, StoryDeskSkeleton } from "@/components/studio/story-desk"
import { SuggestCard, ToolCard } from "@/components/studio/tool-cards"
import { studioTools } from "@/components/studio/tools"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { listPosts, listPostsPage, scheduleSummary } from "@/lib/posts"
import { listDirectory, listScripts } from "@/lib/scripts"
import { listStorybooks } from "@/lib/storybooks"
import { availableNetworks } from "@/lib/publish/adapters"
import { allRules } from "@/lib/publish/registry"
import { legal, site } from "@/lib/site"
import { listAccounts } from "@/lib/social-accounts"

/* The last cell of the tools grid opens an email to whoever answers for
   the studio, with the subject and a prompt already in place, in the
   language the creator is reading: the prompt is theirs to answer. */
const suggestHref = (subject: string, body: string) =>
  `mailto:${legal.email}?${new URLSearchParams({ subject, body }).toString().replaceAll("+", "%20")}`

/* The studio's home: the welcome, with what needs attention across from
   it; where Publish stands; the four tools as pictures and which of them
   can be opened; then the desk with the posts in hand, and the stories. */
export default function StudioPage() {
  const t = useTranslations("studio.home")
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-10 sm:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
        <div className="flex flex-col gap-2">
          {/* The session is request data, so the greeting streams in behind a boundary. */}
          <Suspense fallback={<Skeleton className="h-8 w-64" />}>
            <Greeting />
          </Suspense>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
        </div>
        {/* Nothing stands here until a post fails, so there is nothing to show while it loads. */}
        <Suspense fallback={null}>
          <Attention />
        </Suspense>
      </div>

      {/* Whose accounts, and what is scheduled, come with the request too. */}
      <Suspense fallback={<PublishStatusSkeleton />}>
        <PublishStatus />
      </Suspense>

      {/* The four tools, each a drawing on a paper of its own colour with its
          name beneath, and after them the band that asks for the fifth. Four across where there is room,
          two below that, one on a phone. */}
      <section aria-label={t("tools")} className="flex flex-col gap-6">
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {studioTools.map((tool) => (
            <li key={tool.id}>
              <ToolCard tool={tool} />
            </li>
          ))}
        </ul>
        <SuggestCard href={suggestHref(t("suggest.subject", { site: site.name }), t("suggest.body"))} />
      </section>

      <Suspense fallback={<PublishDeskSkeleton />}>
        <Desk />
      </Suspense>

      <section aria-labelledby="home-stories" className="flex flex-col gap-4">
        <h2 id="home-stories" className="text-base font-heading font-semibold tracking-tight">
          {t("stories")}
        </h2>
        <Suspense fallback={<StoryDeskSkeleton />}>
          <Stories />
        </Suspense>
      </section>
    </main>
  )
}

async function Greeting() {
  const user = await requireUser(site.studioHref)
  const t = await getTranslations("studio.home")
  const first = user.name?.trim().split(/\s+/)[0]
  return <h1 className="text-2xl font-heading font-semibold tracking-tight">{first ? t("welcomeName", { name: first }) : t("welcome")}</h1>
}

/* The posts that did not reach every account: the latest few for the
   menu, and how many there are in all for its count. */
async function Attention() {
  const user = await requireUser(site.studioHref)
  const { posts, total } = await listPostsPage(db(), user.id, "failed", 1, DESK_ROWS)
  return <AttentionMenu posts={posts} total={total} />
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

/* The desk: a few of what is scheduled and what is in draft. Before
   anything is connected or written there is nothing to put on it, and the
   banner above is already asking for an account. */
async function Desk() {
  const user = await requireUser(site.studioHref)
  const [scheduled, drafts] = await Promise.all([
    listPosts(db(), user.id, "scheduled", DESK_ROWS),
    listPosts(db(), user.id, "drafts", DESK_ROWS),
  ])
  if (scheduled.length + drafts.length === 0 && (await listAccounts(db(), user.id)).length === 0) return null
  return <PublishDesk scheduled={scheduled} drafts={drafts} />
}
