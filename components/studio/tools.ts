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
import type { Messages } from "@/messages"

/* The studio's four tools, the built ones first, in the order a piece of
   work moves through them. The sidebar (components/studio/studio-sidebar.tsx) and the studio's
   home page both read this list. A tool without an `href` is not built yet
   and is shown as coming.

   What a creator reads is in the messages, by the ids here
   (messages/<language>/studio.json, under `tools`): `toolWords` and
   `placeWords` below fetch them. The English beside each id is the same
   words as messages/en/studio.json, for anything that is not a page in a
   language, and what a tool the messages have not heard of is shown as
   (components/studio/tools.test.ts keeps the two the same). */

type ToolMessages = Messages["studio"]["tools"]

/** A word beside a place's name, by its name in the messages (studio.badges). */
export type StudioBadge = keyof Messages["studio"]["badges"]

/** A place inside a tool: one of its own pages, listed under the tool's name in the sidebar. */
export type StudioPlace = {
  /** Its name in the messages: studio.tools.<tool>.places.<id>. */
  id: string
  name: string
  /** What is there, in a line under the name. */
  description: string
  icon: Icon
  href: string
  /** Current at its own address only, not on the pages under it: for a front page whose address begins pages that are not its own. */
  exact?: boolean
  /** A word beside the name, such as "New", for a place creators have not seen before. */
  badge?: StudioBadge
}

export type StudioTool = {
  /** Its name in the messages too: studio.tools.<id>. */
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

/** A tool that has its words in the messages, and each of its places theirs: one listed below without them does not compile. */
type Listed = { [Id in keyof ToolMessages]: { id: Id; places: { id: keyof ToolMessages[Id]["places"] }[] } }[keyof ToolMessages]

const listed = [
  {
    id: "library",
    name: "Library",
    title: "Citation suggestions",
    description: "Ask in plain language, and get passages from the WeBuddhist library with their sources.",
    icon: BooksIcon,
    href: "/studio/library",
    places: [
      {
        id: "find",
        name: "Find passages",
        description: "Ask, and get passages to quote",
        icon: MagnifyingGlassIcon,
        href: "/studio/library",
      },
    ],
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
      {
        id: "write",
        name: "Write",
        description: "Plan a story and have it written",
        icon: PenNibIcon,
        href: "/studio/script",
        exact: true,
      },
      { id: "scripts", name: "My scripts", description: "Every story you have started", icon: FilesIcon, href: "/studio/script/scripts" },
      {
        id: "storybooks",
        name: "Storybooks",
        description: "Picture books made from your stories",
        icon: BookOpenIcon,
        href: "/studio/script/storybooks",
        badge: "new",
      },
      {
        id: "directory",
        name: "Directory",
        description: "Scripts other creators have shared",
        icon: UsersThreeIcon,
        href: "/studio/script/directory",
      },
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
      { id: "post", name: "Post", description: "Write a post and send it", icon: NotePencilIcon, href: "/studio/publish" },
      {
        id: "gallery",
        name: "Gallery",
        description: "Everything you have written, as a list or a calendar",
        icon: SquaresFourIcon,
        href: "/studio/publish/gallery",
      },
      {
        id: "accounts",
        name: "Accounts",
        description: "The networks a post can go to",
        icon: PlugsConnectedIcon,
        href: "/studio/publish/accounts",
      },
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
        id: "clip",
        name: "Clip a video",
        description: "Bring a talk and choose its clips",
        icon: FilmStripIcon,
        href: "/studio/clipper",
        badge: "new",
      },
    ],
  },
] satisfies (StudioTool & Listed)[]

export const studioTools: StudioTool[] = listed

/** What `useTranslations("studio.tools")` gives, as far as these need it: a tool's id is any string, so the keys are made here and not known to the compiler. */
type ToolsTranslator = { (key: never): string; has: (key: never) => boolean }

function say(t: ToolsTranslator, key: string, english: string) {
  return t.has(key as never) ? t(key as never) : english
}

/** A tool's name, title and line in the reader's language. A tool the messages do not know keeps its English. */
export function toolWords(t: ToolsTranslator, tool: StudioTool) {
  return {
    name: say(t, `${tool.id}.name`, tool.name),
    title: say(t, `${tool.id}.title`, tool.title),
    description: say(t, `${tool.id}.description`, tool.description),
  }
}

/** The name and line of one of a tool's places in the reader's language. */
export function placeWords(t: ToolsTranslator, tool: StudioTool, place: StudioPlace) {
  const at = `${tool.id}.places.${place.id}`
  return { name: say(t, `${at}.name`, place.name), description: say(t, `${at}.description`, place.description) }
}
