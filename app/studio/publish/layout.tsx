import { ToolNav, type ToolNavLink } from "@/components/studio/tool-nav"

/* The publisher's three places: where a post is written, the gallery of
   what has been written (as a list or on a calendar), and the accounts it
   can go to. A post's own page counts as "Post". */
const links: ToolNavLink[] = [
  { href: "/studio/publish", label: "Post" },
  { href: "/studio/publish/gallery", label: "Gallery" },
  { href: "/studio/publish/accounts", label: "Accounts" },
]

/* The publisher's frame inside the studio's: its three places along the
   top, the page below. */
export default function PublishLayout({ children }: LayoutProps<"/studio/publish">) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <ToolNav label="Publish" links={links} />
      </div>
      {children}
    </div>
  )
}
