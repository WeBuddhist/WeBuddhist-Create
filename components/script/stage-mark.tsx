import { CheckCircleIcon, CircleDashedIcon, CircleHalfIcon } from "@phosphor-icons/react"

import { cn } from "@/lib/utils"

/* Where a stage of the story stands, beside its name on the board's tabs:
   done (green, a check), under way (blue, a half-filled circle) or not
   begun (grey, a dashed circle). The word and the shape say it too, so
   nothing hangs on telling the colours apart. Red is not among them: on
   the tabs it marks the one that is open. */

export type StageState = { label: string; tone: "done" | "under-way" | "not-begun" }

const marks = {
  done: { Icon: CheckCircleIcon, weight: "fill", className: "text-done" },
  "under-way": { Icon: CircleHalfIcon, weight: "fill", className: "text-under-way" },
  "not-begun": { Icon: CircleDashedIcon, weight: "regular", className: "text-muted-foreground" },
} as const

export function StageMark({ label, tone }: StageState) {
  const { Icon, weight, className } = marks[tone]
  return (
    <span className={cn("inline-flex items-center gap-1 font-sans text-xs font-medium tracking-normal normal-case", className)}>
      <Icon aria-hidden weight={weight} className="size-3.5" />
      {label}
    </span>
  )
}
