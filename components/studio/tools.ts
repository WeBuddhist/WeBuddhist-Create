import {
  BookOpenIcon,
  BooksIcon,
  FilesIcon,
  FilmSlateIcon,
  FilmStripIcon,
  MagnifyingGlassIcon,
  NotePencilIcon,
  PaperPlaneTiltIcon,
  PenNibIcon,
  PlugsConnectedIcon,
  SquaresFourIcon,
  TextAlignLeftIcon,
  UsersThreeIcon,
  type Icon,
} from "@/components/icons"

/* The studio's four tools, the built ones first, in the order a piece of
   work moves through them. The sidebar (components/studio/studio-sidebar.tsx) and the studio's
   home page both read this list. A tool without an `href` is not built yet
   and is shown as coming. */
/** A place inside a tool: one of its own pages, listed under the tool's name in the sidebar. */
export type StudioPlace = {
  name: string
  /** What is there, in a line under the name. */
  description: string
  icon: Icon
  href: string
  /** Current at its own address only, not on the pages under it: for a front page whose address begins pages that are not its own. */
  exact?: boolean
  /** A word beside the name, such as "New", for a place creators have not seen before. */
  badge?: string
}

export type StudioTool = {
  id: string
  /** Short name, for the sidebar. */
  name: string
  /** What it does, for the home page. */
  title: string
  description: string
  icon: Icon
  href?: string
  /** The tool's own pages, each a link in the sidebar under the tool's name. */
  places?: StudioPlace[]
}

export const studioTools: StudioTool[] = [
  {
    id: "library",
    name: "Library",
    title: "Citation suggestions",
    description: "Ask in plain language, and get passages from the WeBuddhist library with their sources.",
    icon: BooksIcon,
    href: "/studio/library",
    places: [{ name: "Find passages", description: "Ask, and get passages to quote", icon: MagnifyingGlassIcon, href: "/studio/library" }],
  },
  {
    id: "script",
    name: "Script",
    title: "Write a Buddhist story",
    description: "Say what it is about, and it is written scene by scene with its WeBuddhist library passages beside it.",
    icon: TextAlignLeftIcon,
    href: "/studio/script",
    // "Write" is only its own address: a script's page is under it, and is none of these.
    places: [
      { name: "Write", description: "Plan a story and have it written", icon: PenNibIcon, href: "/studio/script", exact: true },
      { name: "My scripts", description: "Every story you have started", icon: FilesIcon, href: "/studio/script/scripts" },
      {
        name: "Storybooks",
        description: "Picture books made from your stories",
        icon: BookOpenIcon,
        href: "/studio/script/storybooks",
        badge: "New",
      },
      { name: "Directory", description: "Scripts other creators have shared", icon: UsersThreeIcon, href: "/studio/script/directory" },
    ],
  },
  {
    id: "publish",
    name: "Publish",
    title: "Publish everywhere",
    description: "One post, tailored for each network, sent now or on a schedule.",
    icon: PaperPlaneTiltIcon,
    href: "/studio/publish",
    // "Post" is also a post's own page, which is under it; the gallery's pages are the gallery's.
    places: [
      { name: "Post", description: "Write a post and send it", icon: NotePencilIcon, href: "/studio/publish" },
      {
        name: "Gallery",
        description: "Everything you have written, as a list or a calendar",
        icon: SquaresFourIcon,
        href: "/studio/publish/gallery",
      },
      { name: "Accounts", description: "The networks a post can go to", icon: PlugsConnectedIcon, href: "/studio/publish/accounts" },
    ],
  },
  {
    id: "clipper",
    name: "Clipper",
    title: "Clip a long video",
    description: "Bring a long talk, and the moments that stand on their own are proposed as clips.",
    icon: FilmSlateIcon,
    href: "/studio/clipper",
    // A video's own page is under it, and is the front page's to show as current.
    places: [
      {
        name: "Clip a video",
        description: "Bring a talk and choose its clips",
        icon: FilmStripIcon,
        href: "/studio/clipper",
        badge: "New",
      },
    ],
  },
]
