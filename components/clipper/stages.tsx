import { cn } from "cn"

import { CheckIcon, FilmSlateIcon, NotePencilIcon, ScissorsIcon, type Icon } from "@/components/icons"
import { Spinner } from "@/components/ui/spinner"

/* Where a video stands on its way to having clips, as three steps in a
   row: the talk is taken from the video, it is written down, and clips
   are proposed. The steps behind are ticked, the one under way turns and
   says what is happening, the ones ahead wait. It is shown until the
   first clips arrive; a talk that already has clips says "being chosen"
   beside them instead. */

const STEPS: { name: string; icon: Icon }[] = [
  { name: "The talk is taken from the video", icon: FilmSlateIcon },
  { name: "It is written down", icon: NotePencilIcon },
  { name: "Clips are proposed", icon: ScissorsIcon },
]

export function Stages({
  at,
  title,
  note,
  progress,
}: {
  /** The step under way: 0, 1 or 2. */
  at: 0 | 1 | 2
  /** What is happening now, and a line more about it. */
  title: string
  note?: string
  /** How far the step is, 0 to 1, where that is known. */
  progress?: number
}) {
  return (
    <div className="@container rounded-lg border p-4">
      <ol className="flex flex-col gap-3 @xl:flex-row @xl:items-center @xl:gap-2">
        {STEPS.map((step, index) => {
          const done = index < at
          const current = index === at
          const StepIcon = step.icon
          return (
            <li
              key={step.name}
              aria-current={current ? "step" : undefined}
              className={cn(
                "flex min-w-0 items-center gap-2 text-xs",
                index < STEPS.length - 1 && "@xl:flex-1",
                current ? "font-medium" : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border",
                  done && "border-primary/30 bg-primary/10 text-primary",
                  current && "border-primary text-primary",
                )}
              >
                {done ? <CheckIcon aria-hidden className="size-3.5" /> : <StepIcon aria-hidden className="size-3.5" />}
              </span>
              <span className="min-w-0">
                {step.name}
                <span className="sr-only">{done ? " (done)" : current ? " (now)" : " (still to come)"}</span>
              </span>
              {/* The line to the next step, where the steps sit in a row. */}
              {index < STEPS.length - 1 ? <span aria-hidden className="ml-1 hidden h-px min-w-4 flex-1 bg-border @xl:block" /> : null}
            </li>
          )
        })}
      </ol>
      <div role="status" className="mt-4 flex items-start gap-3 border-t pt-4">
        <Spinner className="mt-0.5 shrink-0" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-medium">
            {title}
            {progress !== undefined ? (
              <span className="ml-2 font-normal text-muted-foreground tabular-nums">{Math.round(progress * 100)}%</span>
            ) : null}
          </p>
          {note ? <p className="text-xs text-pretty text-muted-foreground">{note}</p> : null}
        </div>
      </div>
    </div>
  )
}
