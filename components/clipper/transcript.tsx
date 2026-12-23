"use client"

import { memo, useEffect, useMemo, useRef } from "react"
import { cn } from "cn"

import { clock, type ClipView, type Sentence } from "@/lib/clipper/rules"

/* What was heard, as sentences to read, each one a button: pressing a
   sentence plays the video from it, or, while a clip is being marked,
   makes it the clip's first or last sentence. Sentences inside a clip are
   tinted, the one being spoken is underlined, and the box follows the
   video as it plays. The box scrolls by itself, so following the talk
   never moves the page away from the video. */

type Paragraph = { start: number; sentences: Sentence[] }

/** Sentences gathered into paragraphs: a new one after a pause, or when one has run on for most of a minute. */
function paragraphs(all: Sentence[]): Paragraph[] {
  const found: Paragraph[] = []
  for (const sentence of all) {
    const last = found[found.length - 1]
    const before = last?.sentences[last.sentences.length - 1]
    if (!last || !before || sentence.start - before.end > 1500 || sentence.end - last.start > 45_000) {
      found.push({ start: sentence.start, sentences: [sentence] })
    } else last.sentences.push(sentence)
  }
  return found
}

export type Marked = { first: number; last: number | null }

export const Transcript = memo(function Transcript({
  all,
  clips,
  current,
  following,
  marked,
  onPick,
  className,
}: {
  all: Sentence[]
  clips: ClipView[]
  /** The number of the sentence being spoken, or null. */
  current: number | null
  /** Whether to keep the spoken sentence in view: the video is playing. */
  following: boolean
  /** The sentences picked for a clip being marked, or null when none is. */
  marked: Marked | null
  onPick: (sentence: Sentence) => void
  className?: string
}) {
  const grouped = useMemo(() => paragraphs(all), [all])
  // Which sentences are inside a clip: by their middle, as the clips are cut (lib/clipper/rules.ts, span).
  const inClip = useMemo(() => {
    const numbers = new Set<number>()
    for (const sentence of all) {
      const middle = (sentence.start + sentence.end) / 2
      if (clips.some((clip) => middle >= clip.startMs && middle <= clip.endMs)) numbers.add(sentence.number)
    }
    return numbers
  }, [all, clips])

  const box = useRef<HTMLDivElement>(null)
  const spoken = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const frame = box.current
    const sentence = spoken.current
    if (!following || !frame || !sentence) return
    const top = sentence.getBoundingClientRect().top - frame.getBoundingClientRect().top + frame.scrollTop
    const inView = top >= frame.scrollTop && top + sentence.offsetHeight <= frame.scrollTop + frame.clientHeight
    if (!inView) frame.scrollTo({ top: Math.max(0, top - frame.clientHeight / 3), behavior: "smooth" })
  }, [current, following])

  const from = marked ? Math.min(marked.first, marked.last ?? marked.first) : 0
  const to = marked ? Math.max(marked.first, marked.last ?? marked.first) : -1

  return (
    // The frame is one box and the words scroll in another, so the words fade at its ends and its border does not.
    <div className={cn("flex min-h-0 flex-col overflow-hidden rounded-lg border", className)}>
      <div ref={box} className="flex min-h-0 scroll-fade-y flex-col gap-4 overflow-y-auto p-4 text-sm/relaxed">
        {grouped.map((paragraph) => (
          <p key={paragraph.sentences[0].number} className="flex gap-3">
            <span className="w-11 shrink-0 pt-0.5 text-right text-xs text-muted-foreground tabular-nums select-none">
              {clock(paragraph.start)}
            </span>
            <span className="min-w-0">
              {paragraph.sentences.map((sentence) => {
                const isMarked = sentence.number >= from && sentence.number <= to
                const isCurrent = sentence.number === current
                return (
                  <button
                    key={sentence.number}
                    ref={isCurrent ? spoken : undefined}
                    type="button"
                    onClick={() => onPick(sentence)}
                    aria-pressed={marked ? isMarked : undefined}
                    aria-current={isCurrent ? "true" : undefined}
                    className={cn(
                      "mr-1 inline cursor-pointer rounded-xs box-decoration-clone px-0.5 text-left outline-primary hover:bg-muted focus-visible:outline-2",
                      inClip.has(sentence.number) && "bg-primary/10 hover:bg-primary/15",
                      isMarked && "bg-primary/25 hover:bg-primary/30",
                      isCurrent && "underline decoration-primary decoration-2 underline-offset-4",
                    )}
                  >
                    {sentence.text}
                  </button>
                )
              })}
            </span>
          </p>
        ))}
      </div>
    </div>
  )
})
