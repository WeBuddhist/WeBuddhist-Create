"use client"

import { useState, type ReactElement } from "react"
import { useTranslations } from "next-intl"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import type { WhenPayload } from "@/app/[locale]/studio/publish/actions"

/** A moment as <input type="datetime-local"> wants it: local time, no zone. */
function toLocalInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

type Props = {
  /** The button that opens the dialog. */
  trigger: ReactElement
  title: string
  confirmLabel: string
  /** The time it is scheduled for now, when moving it. */
  current?: string | null
  pending: boolean
  onConfirm: (when: WhenPayload) => void
}

/* Picks when a post goes out. The browser's own date and time field: it
   speaks the reader's language and calendar, works with a keyboard and a
   screen reader, and gives a phone its native picker. The time is the
   creator's local time; what is stored is the moment it names, along with
   the zone it was entered in. */
export function ScheduleDialog({ trigger, title, confirmLabel, current, pending, onConfirm }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        {/* Mounted only while open, so "an hour from now" is worked out when it is asked for. */}
        {open ? <ScheduleForm title={title} confirmLabel={confirmLabel} current={current} pending={pending} onConfirm={onConfirm} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function ScheduleForm({ title, confirmLabel, current, pending, onConfirm }: Omit<Props, "trigger">) {
  const t = useTranslations("publish.scheduleDialog")
  const tActions = useTranslations("common.actions")
  const [now] = useState(() => new Date())
  const [value, setValue] = useState(() => {
    if (current && new Date(current) > now) return toLocalInput(new Date(current))
    // An hour ahead, on the next five minutes.
    const start = new Date(now.getTime() + 60 * 60_000)
    start.setMinutes(Math.ceil(start.getMinutes() / 5) * 5, 0, 0)
    return toLocalInput(start)
  })
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const chosen = value ? new Date(value) : null
  const valid = !!chosen && !Number.isNaN(chosen.getTime()) && chosen > now

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (valid && chosen) onConfirm({ at: chosen.toISOString(), timezone: timezone || null })
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <Field data-invalid={!valid || undefined}>
        <FieldLabel htmlFor="schedule-at">{t("label")}</FieldLabel>
        <Input
          id="schedule-at"
          type="datetime-local"
          required
          value={value}
          min={toLocalInput(now)}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={!valid || undefined}
          aria-describedby="schedule-at-help"
        />
        <FieldDescription id="schedule-at-help">
          {!valid ? t("past") : timezone ? t("yourTimeZone", { zone: timezone.replaceAll("_", " ") }) : t("yourTime")}
        </FieldDescription>
      </Field>
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>{tActions("cancel")}</DialogClose>
        <Button type="submit" disabled={!valid || pending}>
          {pending ? <Spinner data-icon="inline-start" /> : null}
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
