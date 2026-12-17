"use client"

import { memo, type CSSProperties } from "react"
import { cn } from "cn"

import { familyOf } from "@/components/storybook/fonts"
import { FittedWords } from "@/components/storybook/fitted-words"
import type { MediaView } from "@/lib/media-rules"
import { PAGE_RATIOS, readable, shareOf, styleOf, type Book, type Cover, type Opening, type Style } from "@/lib/storybook/rules"

/* The book itself, as it is drawn everywhere: in the editor, as a
   thumbnail, in the reader and in the PDF. Every size is a part of the
   page's width, `--page`, so each of them is the same picture larger or
   smaller. Nothing here can be clicked or changed. */

/** What all the pages of a book have in common. Kept apart from the rest, so that typing on one page redraws that page. */
export type Whole = Pick<Book, "format" | "language" | "style">

const sized = (percent: number): CSSProperties["fontSize"] => `calc(var(--page) * ${percent / 100} * var(--fit, 1))`

const wordStyle = (style: Style, percent: number): CSSProperties => ({ fontFamily: familyOf(style.font), fontSize: sized(percent) })

/** A picture on its page: whole, or filling it and kept around its point. */
function Picture({ place, picture }: { place: Pick<Opening, "fit" | "focusX" | "focusY">; picture: MediaView | null }) {
  if (!picture?.url) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a signed link to the creator's own bucket, good for an hour.
    <img
      src={picture.url}
      alt={picture.altText ?? ""}
      className="absolute inset-0 size-full"
      style={{ objectFit: place.fit === "fill" ? "cover" : "contain", objectPosition: `${place.focusX}% ${place.focusY}%` }}
    />
  )
}

type OpeningProps = {
  whole: Whole
  opening: Opening
  picture: MediaView | null
  /** One page under the other on a narrow screen, with the words as long as they are. */
  stacks?: boolean
  onFit?: (fit: number) => void
}

/** Two pages side by side, or one picture or text across both. Tibetan stacks its letters, so its lines are set further apart. */
export const OpeningView = memo(function OpeningView({ whole, opening, picture, stacks = false, onFit }: OpeningProps) {
  const ratio = PAGE_RATIOS[whole.format]
  const style = styleOf(whole.style, opening)
  const alone = opening.layout === "words" || opening.layout === "picture"
  // What one page is wide, of the two that the container (@container) holds.
  const page = "[--page:50cqw]"
  const half = cn("relative min-w-0", alone ? "w-full" : "w-1/2", stacks && "max-sm:w-full")

  const words = (
    <FittedWords
      key="words"
      content={[opening.text, opening.layout, whole.format, ...Object.values(style)].join("|")}
      onFit={onFit}
      className={cn(half, "justify-center p-[calc(var(--page)*0.09)]", stacks && "max-sm:overflow-visible")}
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
    <div key="picture" className={cn(half, stacks && "max-sm:aspect-(--single)")}>
      <Picture place={opening} picture={picture} />
    </div>
  )

  return (
    <div className="@container w-full">
      <div
        className={cn(
          page,
          "flex aspect-(--spread) w-full overflow-hidden",
          stacks && "max-sm:aspect-auto max-sm:flex-col max-sm:[--page:100cqw]",
        )}
        style={{ "--spread": ratio * 2, "--single": ratio, backgroundColor: style.paper, color: style.ink } as CSSProperties}
      >
        {opening.layout === "words-first" ? [words, shown] : null}
        {opening.layout === "picture-first" ? [shown, words] : null}
        {opening.layout === "words" ? words : null}
        {opening.layout === "picture" ? shown : null}
      </div>
    </div>
  )
})

/** The cover: one page, with its title over the picture or under it. */
export const CoverView = memo(function CoverView({
  whole,
  cover,
  picture,
  onFit,
}: {
  whole: Whole
  cover: Cover
  picture: MediaView | null
  onFit?: (fit: number) => void
}) {
  const { style } = whole
  const under = cover.layout === "under"
  const words = (
    <FittedWords
      content={[cover.title, cover.subtitle, cover.author, cover.layout, whole.format, ...Object.values(style)].join("|")}
      onFit={onFit}
      className={cn(
        "px-[calc(var(--page)*0.08)] text-center",
        under
          ? "h-[34%] justify-center"
          : cover.layout === "top"
            ? "pt-[calc(var(--page)*0.06)] pb-[calc(var(--page)*0.14)]"
            : "pt-[calc(var(--page)*0.14)] pb-[calc(var(--page)*0.06)]",
      )}
    >
      <div lang={whole.language ?? undefined} dir="auto" className="flex flex-col gap-[calc(var(--page)*0.015)] break-words text-balance">
        {cover.title.trim() ? (
          <p className="leading-[1.2] font-bold [&:lang(bo)]:leading-[1.75]" style={wordStyle(style, 8)}>
            {cover.title}
          </p>
        ) : null}
        {cover.subtitle.trim() ? (
          <p className="leading-[1.35] [&:lang(bo)]:leading-[1.75]" style={wordStyle(style, 4.2)}>
            {cover.subtitle}
          </p>
        ) : null}
        {cover.author.trim() ? (
          <p className="leading-[1.35] [&:lang(bo)]:leading-[1.75]" style={wordStyle(style, 3.6)}>
            {cover.author}
          </p>
        ) : null}
      </div>
    </FittedWords>
  )
  const worded = [cover.title, cover.subtitle, cover.author].some((line) => line.trim())

  return (
    <div className="@container w-full">
      <div
        className="relative flex aspect-(--single) w-full flex-col overflow-hidden [--page:100cqw]"
        style={{ "--single": PAGE_RATIOS[whole.format], backgroundColor: style.paper, color: style.ink } as CSSProperties}
      >
        <div className={cn("relative min-h-0 w-full flex-1", !under && "absolute inset-0")}>
          <Picture place={cover} picture={picture} />
        </div>
        {!worded ? null : under ? (
          words
        ) : (
          // The paper fades in behind the words, so they read on any picture.
          <div
            className={cn("relative flex max-h-[60%] flex-col", cover.layout === "top" ? "mb-auto" : "mt-auto")}
            style={{
              backgroundImage: `linear-gradient(to ${cover.layout === "top" ? "top" : "bottom"}, transparent, ${style.paper} calc(var(--page) * 0.15))`,
            }}
          >
            {words}
          </div>
        )}
      </div>
    </div>
  )
})

/** What to say of colours that are hard to read. Null when they are not. */
export const colourNotice = (style: Pick<Style, "ink" | "paper">) =>
  readable(style) ? null : "These words are hard to read on this paper. Choose a darker or a lighter one."
