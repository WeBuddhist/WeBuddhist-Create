import { useTranslations } from "next-intl"

import { GalleryViews } from "@/components/publish/gallery-views"
import { NewPostButton } from "@/components/publish/new-post-button"

/* The gallery's frame: its name, the switch between its two views, and the
   way to a new post. All three belong to the static shell and stay put
   while the view below changes, so both views start and end on the same
   edges.

   The grid fills the screen (`data-fill-screen`, components/studio/
   studio-shell.tsx) and scrolls its cards inside it, so this frame stays in
   view; the frame then keeps a least height, below which the whole page
   scrolls instead. The calendar is as tall as its month, and the page
   scrolls as any other. */
export default function GalleryLayout({ children }: LayoutProps<"/[locale]/studio/publish/gallery">) {
  const t = useTranslations("publish.galleryLayout")
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-5 pt-8 pb-6 sm:px-8 fills-screen:min-h-112">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-heading font-semibold tracking-tight">{t("title")}</h1>
        <div className="flex flex-wrap items-center gap-3">
          <GalleryViews />
          <NewPostButton />
        </div>
      </div>
      {children}
    </main>
  )
}
