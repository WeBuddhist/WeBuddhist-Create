import type { Icon } from "@phosphor-icons/react"
import {
  BooksIcon,
  CompassIcon,
  FilmSlateIcon,
  FolderIcon,
  PaperPlaneTiltIcon,
  PenNibIcon,
  TextAlignLeftIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/dist/ssr"

/* The studio's five tools, in the order a piece of work moves through
   them. The dock and the studio's home page both read this list. A tool
   without an `href` is not built yet and is shown as coming. */
/** A place inside a tool: one of its own pages, reached from the dock while that tool is open. */
export type StudioPlace = {
  name: string
  icon: Icon
  href: string
}

export type StudioTool = {
  id: string
  /** Short name, for the dock. */
  name: string
  /** What it does, for the home page. */
  title: string
  description: string
  icon: Icon
  href?: string
  /** The tool's own pages, which the dock lists in a row above the tools while the tool is open. The first is the tool's front page.
      A tool that has them marks its layout with `data-studio-places`, so pages leave room for the taller dock (app/globals.css). */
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
    places: [
      { name: "Write", icon: PenNibIcon, href: "/studio/script" },
      { name: "My scripts", icon: FolderIcon, href: "/studio/script/scripts" },
      { name: "Directory", icon: UsersThreeIcon, href: "/studio/script/directory" },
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
