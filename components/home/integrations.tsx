import type { ReactNode } from "react"
import { useTranslations } from "next-intl"

import { LogoMark } from "@/components/home/logo"
import {
  BooksIcon,
  HourglassIcon,
  LightningIcon,
  PlugsConnectedIcon,
  PuzzlePieceIcon,
  SparkleIcon,
  TerminalWindowIcon,
  type Icon,
} from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

/* The library outside the studio, two ways: an MCP server for whatever
   assistant someone already writes in, and a skill for an agent to install.
   Each is a column: what it is, a picture of where it goes, the name, a line
   on what it does, and one thing to do about it. */

/* Three equal square tiles in a row, sharing their borders: the library, the
   connection, the assistant. The middle one is darker, since the connection
   is the point. */
function McpPicture() {
  const tiles: { icon: Icon; raised?: boolean }[] = [{ icon: BooksIcon }, { icon: PlugsConnectedIcon, raised: true }, { icon: SparkleIcon }]
  return (
    <div className="grid grid-cols-3 overflow-hidden rounded-lg border bg-stage-card">
      {tiles.map(({ icon: Glyph, raised }, index) => (
        <span
          key={index}
          className={cn(
            "flex size-14 items-center justify-center text-muted-foreground",
            index > 0 && "border-l",
            raised && "text-foreground",
          )}
        >
          <Glyph className="size-6" />
        </span>
      ))}
    </div>
  )
}

/* A strip of skill slots: two still empty, then the WeBuddhist skill in
   place, then the agent that runs it. */
function SkillPicture() {
  return (
    <div className="flex items-center gap-1.5 rounded-lg border bg-stage-card p-1.5">
      {[0, 1].map((slot) => (
        <span key={slot} className="flex size-11 items-center justify-center rounded-md border border-dashed text-muted-foreground/50">
          <PuzzlePieceIcon className="size-5" />
        </span>
      ))}
      <span className="flex size-11 items-center justify-center rounded-md bg-muted">
        <LogoMark className="size-6" />
      </span>
      <span className="flex size-11 items-center justify-center text-foreground">
        <TerminalWindowIcon className="size-6" />
      </span>
    </div>
  )
}

/* Neither is ready yet: the label stands where the action will go. */
function ComingSoon() {
  const t = useTranslations("home.integrations")
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
      <HourglassIcon className="size-4 shrink-0" />
      {t("comingSoon")}
    </span>
  )
}

/* `id` is the offering's name in the messages (home.integrations.offerings),
   where its kind, its name and its line are. */
const offerings: {
  id: "mcp" | "skill"
  kindIcon: Icon
  picture: ReactNode
  action: ReactNode
}[] = [
  {
    id: "mcp",
    kindIcon: PlugsConnectedIcon,
    picture: <McpPicture />,
    action: <ComingSoon />,
  },
  {
    id: "skill",
    kindIcon: LightningIcon,
    picture: <SkillPicture />,
    action: <ComingSoon />,
  },
]

export function Integrations() {
  const t = useTranslations("home.integrations")

  return (
    <section id="integrations" aria-labelledby="integrations-heading" className="border-t">
      <h2 id="integrations-heading" className="sr-only">
        {t("heading")}
      </h2>
      <ul className="mx-auto grid max-w-6xl grid-cols-1 gap-y-16 px-5 py-20 sm:grid-cols-2 sm:gap-x-8 sm:px-8 sm:py-28">
        {offerings.map((offering) => (
          <li key={offering.id} className="flex min-w-0 flex-col items-center text-center">
            <Badge variant="secondary" className="h-6 gap-1.5 px-2.5">
              <offering.kindIcon className="text-primary" />
              {t(`offerings.${offering.id}.kind`)}
            </Badge>
            {/* A picture only: the heading and the line under it say it all. */}
            <div aria-hidden="true" className="mt-8 flex h-14 items-center justify-center">
              {offering.picture}
            </div>
            <h3 className="mt-8 text-2xl font-heading font-semibold tracking-tight text-balance">{t(`offerings.${offering.id}.title`)}</h3>
            <p className="mt-3 max-w-sm text-base leading-relaxed text-pretty text-muted-foreground">
              {t(`offerings.${offering.id}.body`)}
            </p>
            <div className="mt-6">{offering.action}</div>
          </li>
        ))}
      </ul>
      {/* Google's reviewers asked whether these reach YouTube: said here,
         where the two are offered, and in the privacy policy's YouTube
         section. */}
      <p className="mx-auto max-w-2xl px-5 pb-20 text-center text-base leading-relaxed text-pretty text-muted-foreground sm:px-8 sm:pb-28">
        {t("reach")}
      </p>
    </section>
  )
}
