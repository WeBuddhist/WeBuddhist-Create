"use client"

import { memo, type ComponentProps, type CSSProperties, type ReactNode } from "react"
import { cn } from "cn"

import { familyOf } from "@/components/storybook/fonts"
import { FittedWords } from "@/components/storybook/fitted-words"
import type { MediaView } from "@/lib/media-rules"
import {
  BOOK_RATIOS,
  CLOSING,
  COVER_LINES,
  isLight,
  pageRatio,
  readable,
  shareOf,
  styleOf,
  type Book,
  type Cover,
  type CoverLine,
  type Opening,
  type Place,
  type Style,
} from "@/lib/storybook/rules"

/* The book itself, as it is drawn everywhere: in the editor, as a
   thumbnail, in the reader and in the PDF. An opening is two pages wide and
   the cover one, all of one height. Every length is a part of one page's
   width, `--page`, so each of them is the same picture larger or smaller.
   Nothing here can be clicked or changed. */

/** What all the pages of a book have in common. Kept apart from the rest, so that typing on one page redraws that page. */
export type Whole = Pick<Book, "format" | "language" | "style">

const sized = (percent: number): CSSProperties["fontSize"] => `calc(var(--page) * ${percent / 100} * var(--fit, 1))`

const wordStyle = (style: Style, percent: number): CSSProperties => ({ fontFamily: familyOf(style.font), fontSize: sized(percent) })

/** A picture, filling its part of the book to every edge and kept around its point. */
function Picture({ place, picture }: { place: Pick<Opening, "focusX" | "focusY">; picture: MediaView | null }) {
  if (!picture?.url) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a signed link to the creator's own bucket, good for an hour.
    <img
      src={picture.url}
      alt={picture.altText ?? ""}
      className="absolute inset-0 size-full object-cover"
      style={{ objectPosition: `${place.focusX}% ${place.focusY}%` }}
    />
  )
}

/* The open book's two pages, or the one of the cover. On a narrow screen,
   where they are asked to stack, one page stands under the other and the
   words are as long as they are. `halves` is false where one thing is
   across both pages: stacked, that is a single page. */
function Sheet({
  whole,
  style,
  single = false,
  stacks = false,
  halves = false,
  fills = false,
  children,
}: {
  whole: Whole
  style: Style
  single?: boolean
  stacks?: boolean
  halves?: boolean
  /** As tall as the box around it on a narrow screen, not of its own shape. */
  fills?: boolean
  children: ReactNode
}) {
  return (
    <div className={cn("@container w-full", fills && "max-sm:h-full")}>
      <div
        className={cn(
          // Figures as the face has them, whatever is around the book: asked for
          // equal ones, some faces widen their spaces too, and lines break elsewhere.
          "relative flex w-full overflow-hidden normal-nums",
          single ? "aspect-(--one) [--page:100cqw]" : "aspect-(--both) [--page:50cqw]",
          stacks && "max-sm:[--page:100cqw]",
          stacks && (halves ? "max-sm:aspect-auto max-sm:flex-col" : "max-sm:aspect-(--one)"),
          fills && "max-sm:aspect-auto max-sm:h-full",
        )}
        style={
          {
            "--both": BOOK_RATIOS[whole.format],
            "--one": pageRatio(whole.format),
            backgroundColor: style.paper,
            color: style.ink,
          } as CSSProperties
        }
      >
        {children}
      </div>
    </div>
  )
}

type OpeningProps = {
  whole: Whole
  opening: Opening
  picture: MediaView | null
  /** One page under the other on a narrow screen. */
  stacks?: boolean
  onFit?: (fit: number) => void
}

/** Two pages side by side, or one picture across both. Words alone are on the right page, the left one left blank: none run over the spine. Tibetan stacks its letters, so its lines are set further apart. */
export const OpeningView = memo(function OpeningView({ whole, opening, picture, stacks = false, onFit }: OpeningProps) {
  const style = styleOf(whole.style, opening)
  const halves = opening.layout !== "picture"
  const alone = opening.layout === "words"
  const part = cn("relative min-w-0", halves ? "w-1/2" : "w-full", stacks && "max-sm:w-full")

  const words = (
    <FittedWords
      key="words"
      content={[opening.text, opening.layout, whole.format, ...Object.values(style)].join("|")}
      onFit={onFit}
      className={cn(
        part,
        "justify-center p-[calc(var(--page)*0.1)]",
        stacks && "max-sm:overflow-visible",
        stacks && alone && "max-sm:aspect-(--one)",
      )}
    >
      <p
        lang={whole.language ?? undefined}
        dir="auto"
        className={cn(
          "leading-[1.55] break-words [&:lang(bo)]:leading-[1.9] whitespace-pre-line",
          style.align === "center" ? "text-center" : "text-start",
        )}
        style={wordStyle(style, shareOf(style.size))}
      >
        {opening.text}
      </p>
    </FittedWords>
  )
  const shown = (
    <div key="picture" className={cn(part, stacks && halves && "max-sm:aspect-(--one)")}>
      <Picture place={opening} picture={picture} />
    </div>
  )

  return (
    <Sheet whole={whole} style={style} stacks={stacks} halves={halves}>
      {opening.layout === "words-first" ? [words, shown] : null}
      {opening.layout === "picture-first" ? [shown, words] : null}
      {alone ? [<div key="blank" className={cn("w-1/2", stacks && "max-sm:hidden")} />, words] : null}
      {alone && opening.id === CLOSING ? (
        <p
          lang="en"
          className={cn("absolute right-0 bottom-[calc(var(--page)*0.05)] w-1/2 text-center opacity-75", stacks && "max-sm:w-full")}
          style={wordStyle(style, 2.8)}
        >
          Powered by WeBuddhist
        </p>
      ) : null}
      {opening.layout === "picture" ? shown : null}
    </Sheet>
  )
})

/* The shadow that lets words read on a picture: light around dark words and
   dark around light ones, in two layers, one close to the letters and one as
   wide as was chosen. In the PDF a shadow can show as a grey box around the
   words, so there the two layers are blurred copies of the words, behind
   them; a filter blurs by half of what a shadow calls its blur. */
const SHADOW = cn(
  "[text-shadow:0_0_min(0.08em,var(--blur))_var(--shadow),0_0_var(--blur)_var(--shadow)] print:[text-shadow:none]",
  "relative isolate print:before:absolute print:before:inset-0 print:before:-z-10 print:before:text-(--shadow) print:before:content-[attr(data-words)]",
  "print:before:[filter:blur(calc(min(0.08em,var(--blur))/2))]",
  "print:after:absolute print:after:inset-0 print:after:-z-10 print:after:text-(--shadow) print:after:content-[attr(data-words)]",
  "print:after:[filter:blur(calc(var(--blur)/2))]",
)

const shadowStyle = ({ ink, shadow }: Pick<Place, "ink" | "shadow">) => {
  const part = shadow.strength / 100
  // Light shows less than dark does at the same strength, so it is given more.
  const colour = isLight(ink) ? `rgb(0 0 0 / ${part})` : `rgb(255 255 255 / ${1 - (1 - part) ** 2})`
  return { "--shadow": colour, "--blur": `${shadow.blur / 100}em` } as CSSProperties
}

/** The cover, one page in size: a picture to every edge, and the words on it, each where it was put. */
export const CoverView = memo(function CoverView({
  whole,
  cover,
  picture,
  onFit,
  handle,
  fills = false,
}: {
  whole: Whole
  cover: Cover
  picture: MediaView | null
  /** As tall as the box around it on a narrow screen, as the reader has it: the picture is cut to fill it, and the words keep their places. */
  fills?: boolean
  onFit?: (fit: number) => void
  /** What makes a line one that can be taken hold of, in the editor. */
  handle?: (line: CoverLine) => ComponentProps<"div">
}) {
  const { style } = whole
  return (
    <Sheet whole={whole} style={style} single fills={fills}>
      <Picture place={cover} picture={picture} />
      {COVER_LINES.map(({ key }) => {
        if (!cover[key].trim()) return null
        const { x, y, size, width, ink, shadow } = cover.places[key]
        const { className, ...held } = handle?.(key) ?? {}
        return (
          <FittedWords
            key={key}
            {...held}
            content={[cover[key], size, width, whole.format, whole.language, style.font].join("|")}
            onFit={key === "title" ? onFit : undefined}
            className={cn("absolute max-h-full w-max overflow-visible p-[calc(var(--page)*0.025)]", className)}
            style={{ ...placed({ x, y }), maxWidth: `${width}%` }}
          >
            <p
              lang={whole.language ?? undefined}
              dir="auto"
              data-words={cover[key]}
              className={cn(
                "text-center text-balance",
                SHADOW,
                key === "title" ? "leading-[1.1] font-bold" : "leading-[1.3]",
                "[&:lang(bo)]:leading-[1.75]",
              )}
              style={{ ...wordStyle(style, size), color: ink, ...shadowStyle({ ink, shadow }) }}
            >
              {cover[key]}
            </p>
          </FittedWords>
        )
      })}
    </Sheet>
  )
})

/** Puts a box at its shares of the room left over in the one around it. */
export const placed = ({ x, y }: Pick<Place, "x" | "y">) => ({ left: `${x}%`, top: `${y}%`, translate: `-${x}% -${y}%` })

/** What to say of colours that are hard to read. Null when they are not. */
export const colourNotice = (style: Pick<Style, "ink" | "paper">) =>
  readable(style) ? null : "These words are hard to read on this paper. Choose a darker or a lighter one."
