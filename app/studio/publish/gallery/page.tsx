import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"

import { NotePencilIcon, PaperPlaneTiltIcon, PlugsIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { NewPostButton } from "@/components/publish/new-post-button"
import { GalleryPager } from "@/components/publish/gallery-pager"
import { PostGrid } from "@/components/publish/post-grid"
import { HowItWorks, type Step } from "@/components/studio/how-it-works"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { GALLERY_PAGE_SIZE, listPostsPage, type PostFilter } from "@/lib/posts"
import { isWorkerOn } from "@/lib/publish/ticker"
import { listAccounts } from "@/lib/social-accounts"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Gallery" }

const filters: { id: PostFilter; label: string; none: string }[] = [
  { id: "all", label: "All", none: "" },
  { id: "drafts", label: "Drafts", none: "Nothing is waiting to be finished." },
  { id: "scheduled", label: "Scheduled", none: "Nothing is on the schedule." },
  { id: "published", label: "Published", none: "Nothing has gone out yet." },
  { id: "failed", label: "Needs attention", none: "Nothing has failed. Posts that did not reach every account show up here." },
]

const GALLERY = "/studio/publish/gallery"

/* What publishing is, shown until the first post is written. */
const STEPS: Step[] = [
  { icon: PlugsIcon, title: "Connect your accounts", line: "Each social account is connected once, and its sign-in kept encrypted." },
  {
    icon: NotePencilIcon,
    title: "Write a post once",
    line: "Words and a picture or a video, checked against each network's rules as you write.",
  },
  {
    icon: PaperPlaneTiltIcon,
    title: "Send it, or schedule it",
    line: "It goes to every account you chose, and what went out, or did not, is kept here.",
  },
]

/* The gallery as a grid: a creator's posts, newest change first, or one
   kind of them, twelve to a page (?page=2). Only the page asked for is
   read from the database, with a count for the way between pages. The
   frame around it is the gallery's (layout.tsx); which kind and page were
   asked for and whose posts they are come with the request, so everything
   here streams in behind the boundary.

   It fills the screen: the row of kinds stays at the top and the pager at
   the foot, and only the cards scroll between them. */
export default function GalleryPage({ searchParams }: PageProps<"/studio/publish/gallery">) {
  return (
    <Suspense fallback={<PostGridSkeleton />}>
      <Posts searchParams={searchParams} />
    </Suspense>
  )
}

async function Posts({ searchParams }: Pick<PageProps<"/studio/publish/gallery">, "searchParams">) {
  const { show, page: asked } = await searchParams
  const filter = filters.find((item) => item.id === show) ?? filters[0]
  const user = await requireUser(GALLERY)
  const [{ posts, page, pageCount, total }, accounts] = await Promise.all([
    listPostsPage(db(), user.id, filter.id, Number(asked) || 1),
    listAccounts(db(), user.id),
  ])
  const pageHref = (to: number) => {
    const query = new URLSearchParams()
    if (filter.id !== "all") query.set("show", filter.id)
    if (to > 1) query.set("page", String(to))
    return query.size ? `${GALLERY}?${query}` : GALLERY
  }
  // Nothing connected: connecting comes before writing.
  const starting = accounts.length === 0

  return (
    <div data-fill-screen className="flex min-h-0 flex-1 flex-col gap-6">
      <nav aria-label="Which posts" className="flex shrink-0 flex-wrap gap-1.5">
        {filters.map((item) => (
          <Link
            key={item.id}
            href={item.id === "all" ? GALLERY : `${GALLERY}?show=${item.id}`}
            aria-current={item.id === filter.id ? "true" : undefined}
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2",
              "aria-[current=true]:border-primary aria-[current=true]:bg-primary/10 aria-[current=true]:font-medium aria-[current=true]:text-primary",
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {filter.id === "all" && posts.length === 0 ? (
        // Nothing written yet: how it works, and the first step, which is connecting when nothing is connected.
        <HowItWorks tool="publish" id="how-publishing-works" heading="Write once, post everywhere" steps={STEPS}>
          {starting ? (
            <Button render={<Link href="/studio/publish/accounts" />} nativeButton={false}>
              <PlugsIcon data-icon="inline-start" />
              Connect an account
            </Button>
          ) : (
            <NewPostButton />
          )}
        </HowItWorks>
      ) : posts.length === 0 ? (
        <Empty className="rounded-lg border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PaperPlaneTiltIcon />
            </EmptyMedia>
            <EmptyTitle>No {filter.label.toLowerCase()} posts</EmptyTitle>
            <EmptyDescription>{filter.none}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          {/* The cards scroll here, under the frame. The space around them keeps a focused card's outline in view. */}
          <div className="-m-1 min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
            <PostGrid posts={posts} workerOn={isWorkerOn()} />
          </div>
          <GalleryPager page={page} pageCount={pageCount} total={total} shown={posts.length} size={GALLERY_PAGE_SIZE} href={pageHref} />
        </>
      )}
    </div>
  )
}

function PostGridSkeleton() {
  return (
    <div role="status" data-fill-screen className="flex min-h-0 flex-1 flex-col gap-6">
      <span className="sr-only">Loading your posts</span>
      {/* Where the row of kinds goes, and as tall. */}
      <Skeleton className="h-[26px] w-72 max-w-full" />
      {/* The grid's own columns (PostGrid) and a card's height, so nothing moves when the posts arrive. */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-3">
        {[0, 1, 2].map((card) => (
          <div key={card} className="flex flex-col gap-4 rounded-lg border p-4">
            <div className="flex min-h-15 flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-5 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
