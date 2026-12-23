import { Fragment, type ReactNode } from "react"
import { useTranslations } from "next-intl"

import { citedKeys, withoutCues } from "@/lib/script/rules"
import { cn } from "@/lib/utils"

/* A script's text, set for reading. The text is Markdown of the plainest
   kind, which is all a spoken script needs: paragraphs, the odd heading,
   emphasis, a quoted block. Each citation mark, `[[p3]]`, becomes a small
   number that leads to its passage in the list of sources
   (components/script/sources.tsx), numbered in the order the script first
   cites them. A visual cue, `[Visual: ...]` on a line of its own, is not
   spoken and is not shown here: the storyboard's cards
   (components/script/storyboard-column.tsx) are where it is read. Nothing here is set as HTML: the text only ever
   becomes elements built by this file. */

/** The id of a source's entry in the list, for a mark to point at. */
export const sourceAnchor = (key: string) => `source-${key}`

const INLINE = /\[\[(p\d+)\]\]|\*\*(.+?)\*\*|(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])|(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])/g

/** Where a mark leads: a number for each cited passage, and the page whose list of sources holds them. */
type Marks = { numbers: Map<string, number>; sourcesAt: string | null; t: ReturnType<typeof useTranslations<"script.scriptText">> }

function inline(text: string, marks: Marks): ReactNode[] {
  const parts: ReactNode[] = []
  let from = 0
  for (const match of text.matchAll(INLINE)) {
    // A mark sits against the words it belongs to, whatever space the writer left before it.
    const before = text.slice(from, match.index)
    parts.push(match[1] ? before.replace(/[ \t]+$/, "") : before)
    from = match.index + match[0].length
    const key = `${match.index}`
    if (match[1]) {
      const number = marks.numbers.get(match[1])
      if (number) {
        parts.push(
          <sup key={key} className="ms-0.5 text-[0.7em] font-medium">
            {marks.sourcesAt === null ? (
              <span className="text-primary">
                {marks.t.rich("mark", { number, hidden: (chunks) => <span className="sr-only">{chunks}</span> })}
              </span>
            ) : (
              <a
                href={`${marks.sourcesAt}#${sourceAnchor(match[1])}`}
                aria-label={marks.t("label", { number })}
                className="text-primary underline-offset-2 outline-primary hover:underline focus-visible:outline-2"
              >
                {number}
              </a>
            )}
          </sup>,
        )
      }
    } else if (match[2]) parts.push(<strong key={key}>{inline(match[2], marks)}</strong>)
    else parts.push(<em key={key}>{inline(match[3] ?? match[4], marks)}</em>)
  }
  parts.push(text.slice(from))
  return parts
}

/** Lines of a paragraph stay lines: verse is quoted line by line. */
function lines(text: string, marks: Marks): ReactNode[] {
  return text.split("\n").map((line, index) => (
    <Fragment key={index}>
      {index > 0 ? <br /> : null}
      {inline(line, marks)}
    </Fragment>
  ))
}

type Props = {
  body: string
  className?: string
  /** The page whose list of sources the marks lead to. Left out, it is this page; null where there is no list yet, and the marks are numbers only. */
  sourcesAt?: string | null
  /** The whole script, when `body` is one part of it, so that the marks carry the script's numbers and not the part's. */
  numbering?: string
}

export function ScriptText({ body, className, sourcesAt = "", numbering = body }: Props) {
  const t = useTranslations("script.scriptText")
  const marks: Marks = { numbers: new Map(citedKeys(numbering).map((key, index) => [key, index + 1])), sourcesAt, t }
  const blocks = withoutCues(body)
    .split(/\n\s*\n/)
    .filter((block) => block.trim())
  return (
    <div className={cn("flex flex-col gap-4 text-base leading-relaxed text-pretty break-words", className)}>
      {blocks.map((block, index) => {
        const heading = /^(#{1,6})\s+([\s\S]*)$/.exec(block)
        if (heading) {
          return (
            <h2 key={index} className="mt-2 font-heading text-lg font-semibold tracking-tight">
              {inline(heading[2].replace(/\s*#+\s*$/, ""), marks)}
            </h2>
          )
        }
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(block)) return <hr key={index} className="my-2" />
        if (block.split("\n").every((line) => line.startsWith(">"))) {
          return (
            <blockquote key={index} className="border-s-2 border-primary/40 ps-4 text-muted-foreground italic">
              {lines(block.replace(/^>[ \t]?/gm, ""), marks)}
            </blockquote>
          )
        }
        return <p key={index}>{lines(block, marks)}</p>
      })}
    </div>
  )
}
