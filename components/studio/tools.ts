import type { Icon } from "@phosphor-icons/react"
import {
  BookOpenIcon,
  BooksIcon,
  CompassIcon,
  FilmSlateIcon,
  MagnifyingGlassIcon,
  FilesIcon,
  NotePencilIcon,
  PaperPlaneTiltIcon,
  PenNibIcon,
  PlugsConnectedIcon,
  SquaresFourIcon,
  TextAlignLeftIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/dist/ssr"

/* The studio's five tools, in the order a piece of work moves through
   them. The sidebar (components/studio/studio-sidebar.tsx) and the studio's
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
    description: "Ask in plain language and get passages from the WeBuddhist library, each with its source.",
    icon: BooksIcon,
    href: "/studio/library",
    places: [{ name: "Find passages", description: "Ask, and get passages to quote", icon: MagnifyingGlassIcon, href: "/studio/library" }],
  },
  {
    id: "script",
    name: "Script",
    title: "Write a Buddhist story",
    description:
      "Say what the story is about, who it is for and how long it runs. It is written as a script, scene by scene, with the library passages it draws on kept beside it.",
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
    id: "skills",
    name: "Skills",
    title: "Start from a skill",
    description: "A directory of formats made for Buddhist content, from verse explainers to guided meditations.",
    icon: CompassIcon,
  },
  {
    id: "clipper",
    name: "Clipper",
    title: "Clip a long video",
    description: "Bring a talk or a teaching and get short clips cut from its strongest moments, captioned and sized for each network.",
    icon: FilmSlateIcon,
  },
  {
    id: "publish",
    name: "Publish",
    title: "Publish everywhere",
    description: "Write one post, tailor it for each network, and publish it now or on a schedule.",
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
]
