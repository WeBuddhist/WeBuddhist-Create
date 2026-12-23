import { useTranslations } from "next-intl"

import { CheckIcon, ClockIcon, PencilSimpleIcon, WarningIcon, type Icon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { postLooks, targetLooks, type StatusLook } from "@/components/publish/status-labels"
import type { PostStatus, PostTargetStatus } from "@/lib/db/schema"

/* Each status as a badge: its mark, then its word in the page's language.
   Which mark goes with each comes from status-labels.ts, where a page that
   needs only the words takes them from (useStatusLabels). The calendar
   (calendar-grid.tsx) draws the same marks on its own cells. */

export { postStatusLabel, targetStatusLabel, useStatusLabels } from "@/components/publish/status-labels"

const marks: Record<NonNullable<StatusLook["mark"]>, Icon> = {
  pencil: PencilSimpleIcon,
  clock: ClockIcon,
  check: CheckIcon,
  warning: WarningIcon,
}

function StatusBadge({ look, label }: { look: StatusLook; label: string }) {
  const Mark = look.mark ? marks[look.mark] : null
  return (
    <Badge variant={look.variant}>
      {look.busy ? <Spinner data-icon="inline-start" /> : Mark ? <Mark aria-hidden data-icon="inline-start" /> : null}
      {label}
    </Badge>
  )
}

export function PostStatusBadge({ status }: { status: PostStatus }) {
  const t = useTranslations("publish.status")
  return <StatusBadge look={postLooks[status]} label={t(`post.${status}`)} />
}

export function TargetStatusBadge({ status }: { status: PostTargetStatus }) {
  const t = useTranslations("publish.status")
  return <StatusBadge look={targetLooks[status]} label={t(`target.${status}`)} />
}
