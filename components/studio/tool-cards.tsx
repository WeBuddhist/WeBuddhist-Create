import Image, { type StaticImageData } from "next/image"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import type { CSSProperties } from "react"

import { ArrowRightIcon, LightbulbFilamentIcon } from "@/components/icons"
import { toolWords, type StudioTool } from "@/components/studio/tools"
import { cn } from "@/lib/utils"
import clipper from "@/public/studio/clipper.webp"
import library from "@/public/studio/library.webp"
import publish from "@/public/studio/publish.webp"
import script from "@/public/studio/script.webp"

/* The studio's tools on its home page, each a tile of coloured paper with
   a drawing in oil pastel on it, its name and a line beneath. The drawings
   are the studio's own, drawn once and kept in public/studio with the
   white of their paper taken out (scripts/draw-tool-pictures.mjs), so
   the strokes sit on the tile and the flecks between them show it
   through, in the light and in the dark. Each tool has a paper of its own
   colour, the colour its drawing is mostly made of: sand, evening pink,
   water, grass. The tiles and the band are rounder than the studio's
   other boxes: sheets of paper laid on the page, not panels of its
   frame. A tool that is not built yet keeps its tile, its drawing
   faded, and says it is coming.

   After the tools, a band asks for the fifth. */

type Paper = {
  picture: StaticImageData
  /** The tile's colour in the light appearance, a pale tint of the drawing's own. */
  light: string
  /** ...and in the dark: the same hue, deep, a step up from the page as every surface is. */
  dark: string
}

/** Each tool's drawing and paper, by its id. A tool without one is set on the page itself. A tool's own page may lay the same sheet down. */
export const papers: Record<string, Paper> = {
  library: { picture: library, light: "oklch(0.94 0.035 85)", dark: "oklch(0.27 0.03 80)" },
  script: { picture: script, light: "oklch(0.93 0.035 40)", dark: "oklch(0.27 0.035 35)" },
  publish: { picture: publish, light: "oklch(0.94 0.03 230)", dark: "oklch(0.27 0.03 240)" },
  clipper: { picture: clipper, light: "oklch(0.94 0.03 135)", dark: "oklch(0.265 0.025 140)" },
}

/** The drawing's share of the screen at each width the grid takes (app/[locale]/studio/page.tsx), for the browser to pick a size. */
const SIZES = "(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw"

export function ToolCard({ tool }: { tool: StudioTool }) {
  const t = useTranslations("studio.toolCards")
  const words = toolWords(useTranslations("studio.tools"), tool)
  const paper = papers[tool.id]
  const body = (
    <>
      {paper ? <Drawing picture={paper.picture} faded={!tool.href} /> : null}
      <span className="flex flex-wrap items-baseline gap-x-2 font-heading text-lg font-semibold tracking-tight">
        {words.title}
        {tool.href ? null : <span className="font-sans text-xs font-normal text-muted-foreground">{t("comingSoon")}</span>}
      </span>
      <span className="text-sm leading-relaxed text-pretty text-muted-foreground">{words.description}</span>
      {tool.href ? (
        <span className="mt-auto flex items-center gap-1 pt-2 text-sm font-medium text-primary">
          {t("open")}
          <ArrowRightIcon aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      ) : null}
    </>
  )
  const tile = "flex h-full flex-col gap-1.5 rounded-2xl bg-(--paper) p-5 dark:bg-(--paper-dark)"
  const style = paper ? ({ "--paper": paper.light, "--paper-dark": paper.dark } as CSSProperties) : undefined
  return tool.href ? (
    <Link href={tool.href} style={style} className={cn(tile, "group -outline-offset-2 outline-primary focus-visible:outline-2")}>
      {body}
    </Link>
  ) : (
    <div style={style} className={tile}>
      {body}
    </div>
  )
}

/** The band after the tools: the shape of a tool that is not there yet, asking what it should be. */
export function SuggestCard({ href }: { href: string }) {
  const t = useTranslations("studio.toolCards.suggest")
  return (
    <a
      href={href}
      className="group flex flex-col gap-3 rounded-2xl border border-dashed border-muted-foreground/40 px-5 py-4 -outline-offset-2 outline-primary hover:border-primary/60 hover:bg-muted/50 focus-visible:outline-2 sm:flex-row sm:items-center sm:gap-5"
    >
      <LightbulbFilamentIcon aria-hidden className="size-5 shrink-0 text-primary" />
      <span className="flex flex-col gap-0.5 sm:flex-1">
        <span className="text-sm font-medium">{t("title")}</span>
        <span className="text-sm text-pretty text-muted-foreground">{t("body")}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary">
        {t("action")}
        <ArrowRightIcon aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </a>
  )
}

/* The drawing on its tile. It has no paper of its own, so its ragged
   stroke edges are the shape it takes on the tile. On hover it lifts a
   little and turns a hair, as a loose sheet would under a finger; not
   where motion is unwelcome. A drawing that is only decoration says
   nothing to assistive technology: the words beside it do. */
function Drawing({ picture, faded }: { picture: StaticImageData; faded: boolean }) {
  return (
    <span
      aria-hidden
      className="relative mb-3 block aspect-[4/3] transition-transform duration-300 ease-out-strong motion-safe:group-hover:-translate-y-1 motion-safe:group-hover:-rotate-[0.8deg]"
    >
      <Image src={picture} alt="" fill sizes={SIZES} className={cn("object-contain", faded && "opacity-60 grayscale-[0.5]")} />
    </span>
  )
}
