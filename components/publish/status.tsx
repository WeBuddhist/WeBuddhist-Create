import { CheckIcon, ClockIcon, PencilSimpleIcon, WarningIcon, type Icon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { postLooks, targetLooks, type StatusLook } from "@/components/publish/status-labels"
import type { PostStatus, PostTargetStatus } from "@/lib/db/schema"

/* Each status as a badge: its mark, then its word. The words and which
   mark goes with each come from status-labels.ts, where a page that needs
   only the words takes them from. The calendar (calendar-grid.tsx) draws
   the same marks on its own cells. */

export { postStatusLabel, targetStatusLabel } from "@/components/publish/status-labels"

const marks: Record<NonNullable<StatusLook["mark"]>, Icon> = {
  pencil: PencilSimpleIcon,
  clock: ClockIcon,
  check: CheckIcon,
  warning: WarningIcon,
}

function StatusBadge({ look }: { look: StatusLook }) {
  const Mark = look.mark ? marks[look.mark] : null
  return (
    <Badge variant={look.variant}>
      {look.busy ? <Spinner data-icon="inline-start" /> : Mark ? <Mark aria-hidden data-icon="inline-start" /> : null}
      {look.label}
    </Badge>
  )
}

export function PostStatusBadge({ status }: { status: PostStatus }) {
  return <StatusBadge look={postLooks[status]} />
}

export function TargetStatusBadge({ status }: { status: PostTargetStatus }) {
  return <StatusBadge look={targetLooks[status]} />
}
