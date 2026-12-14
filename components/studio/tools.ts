import type { Icon } from "@phosphor-icons/react"
import { BooksIcon, CompassIcon, FilmSlateIcon, PaperPlaneTiltIcon, TextAlignLeftIcon } from "@phosphor-icons/react/dist/ssr"

/* The studio's five tools, in the order a piece of work moves through
   them. The header's links and the studio's home page both read this list.
   A tool without an `href` is not built yet and is shown as coming. */
/** A place inside a tool: one of its own pages, listed in the menu the tool's name opens in the header. */
export type StudioPlace = {
  name: string
  href: string
  /** Current at its own address only, not on the pages under it: for a front page whose address begins pages that are not its own. */
  exact?: boolean
}

export type StudioTool = {
  id: string
  /** Short name, for the header. */
  name: string
  /** What it does, for the home page. */
  title: string
  description: string
  icon: Icon
  href?: string
  /** The tool's own pages. With them, the tool's name in the header opens a menu of these and is not itself a link. */
  places?: StudioPlace[]
}

export const studioTools: StudioTool[] = [
  {
    id: "library",
    name: "Library",
    title: "Search the texts",
    description: "Ask in plain language and get passages from the WeBuddhist library, each with its source.",
    icon: BooksIcon,
  },
  {
    id: "script",
    name: "Script",
    title: "Draft the script",
    description: "Say the topic and the length. The script is written for speaking, with the library passages it quotes kept beside it.",
    icon: TextAlignLeftIcon,
    href: "/studio/script",
    // "Write" is only its own address: a script's page is under it, and is none of the three.
    places: [
      { name: "Write", href: "/studio/script", exact: true },
      { name: "My scripts", href: "/studio/script/scripts" },
      { name: "Directory", href: "/studio/script/directory" },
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
    id: "video",
    name: "Video",
    title: "Generate the video",
    description: "Turn the script into scenes and render them with AI video.",
    icon: FilmSlateIcon,
  },
  {
    id: "publish",
    name: "Publish",
    title: "Publish everywhere",
    description: "Write one post, tailor it for each network, and publish it now or on a schedule.",
    icon: PaperPlaneTiltIcon,
    href: "/studio/publish",
  },
]
