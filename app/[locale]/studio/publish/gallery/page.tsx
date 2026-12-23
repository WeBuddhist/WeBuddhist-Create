import type { Metadata } from "next"
import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { getTranslations } from "next-intl/server"
import { Link } from "@/i18n/navigation"

import { PaperPlaneTiltIcon, PlugsIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { NewPostButton } from "@/components/publish/new-post-button"
import { GalleryPager } from "@/components/publish/gallery-pager"
import { PostGrid } from "@/components/publish/post-grid"
import { requireUser } from "@/lib/auth"
import { db } from "@/lib/db"
import { GALLERY_PAGE_SIZE, listPostsPage, type PostFilter } from "@/lib/posts"
import { isWorkerOn } from "@/lib/publish/ticker"
import { listAccounts } from "@/lib/social-accounts"
import { cn } from "@/lib/utils"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("publish.galleryPage")
  return { title: t("metaTitle") }
}

/* The kinds of post the gallery can show, in the order of their links. What
   each is called, and what the gallery says when it has none of that kind,
   are publish.galleryPage.filters.<id>. */
const filters: PostFilter[] = ["all", "drafts", "scheduled", "published", "failed"]

const GALLERY = "/studio/publish/gallery"

/* The gallery as a grid: a creator's posts, newest change first, or one
   kind of them, twelve to a page (?page=2). Only the page asked for is
   read from the database, with a count for the way between pages. The
   frame around it is the gallery's (layout.tsx); which kind and page were
   asked for and whose posts they are come with the request, so everything
   here streams in behind the boundary.

   It fills the screen: the row of kinds stays at the top and the pager at
   the foot, and only the cards scroll between them. */
export default function GalleryPage({ searchParams }: PageProps<"/[locale]/studio/publish/gallery">) {
  return (
    <Suspense fallback={<PostGridSkeleton />}>
      <Posts searchParams={searchParams} />
    </Suspense>
  )
}

async function Posts({ searchParams }: Pick<PageProps<"/[locale]/studio/publish/gallery">, "searchParams">) {
  const { show, page: asked } = await searchParams
  const filter = filters.find((item) => item === show) ?? filters[0]
  const user = await requireUser(GALLERY)
  const t = await getTranslations("publish.galleryPage")
  const [{ posts, page, pageCount, total }, accounts] = await Promise.all([
    listPostsPage(db(), user.id, filter, Number(asked) || 1),
    listAccounts(db(), user.id),
  ])
  const pageHref = (to: number) => {
    const query = new URLSearchParams()
    if (filter !== "all") query.set("show", filter)
    if (to > 1) query.set("page", String(to))
    return query.size ? `${GALLERY}?${query}` : GALLERY
  }
  // Nothing written and nothing connected: connecting comes first.
  const starting = filter === "all" && posts.length === 0 && accounts.length === 0

  return (
    <div data-fill-screen className="flex min-h-0 flex-1 flex-col gap-6">
      <nav aria-label={t("filtersLabel")} className="flex shrink-0 flex-wrap gap-1.5">
        {filters.map((item) => (
          <Link
            key={item}
            href={item === "all" ? GALLERY : `${GALLERY}?show=${item}`}
            aria-current={item === filter ? "true" : undefined}
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2",
              "aria-[current=true]:border-primary aria-[current=true]:bg-primary/10 aria-[current=true]:font-medium aria-[current=true]:text-primary",
            )}
          >
            {t(`filters.${item}.label`)}
          </Link>
        ))}
      </nav>
      {starting ? (
        <Empty className="rounded-lg border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PlugsIcon />
            </EmptyMedia>
            <EmptyTitle>{t("start.title")}</EmptyTitle>
            <EmptyDescription>{t("start.body")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link href="/studio/publish/accounts" />} nativeButton={false}>
              <PlugsIcon data-icon="inline-start" />
              {t("start.connect")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : posts.length === 0 ? (
        <Empty className="rounded-lg border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PaperPlaneTiltIcon />
            </EmptyMedia>
            <EmptyTitle>{t(`filters.${filter}.noneTitle`)}</EmptyTitle>
            <EmptyDescription>{t(`filters.${filter}.none`)}</EmptyDescription>
          </EmptyHeader>
          {filter === "all" ? (
            <EmptyContent>
              <NewPostButton />
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <>
          {/* The cards scroll here, under the frame. The space around them keeps a focused card's outline in view. */}
          <div className="-m-1 min-h-0 flex-1 scroll-fade-y overflow-y-auto overscroll-contain p-1">
            <PostGrid posts={posts} workerOn={isWorkerOn()} />
          </div>
          <GalleryPager page={page} pageCount={pageCount} total={total} shown={posts.length} size={GALLERY_PAGE_SIZE} href={pageHref} />
        </>
      )}
    </div>
  )
}

function PostGridSkeleton() {
  const t = useTranslations("publish.galleryPage")
  return (
    <div role="status" data-fill-screen className="flex min-h-0 flex-1 flex-col gap-6">
      <span className="sr-only">{t("loading")}</span>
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
