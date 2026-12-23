"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { cn } from "cn"

import { CheckIcon, PencilSimpleIcon, XIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MAX_TITLE_LENGTH } from "@/lib/clipper/rules"

/* A title with a pencil beside it: pressed, the title becomes a box to
   type the new one in. A video's title and a clip's are both changed
   this way. */
export function EditableTitle({
  title,
  what,
  as: Heading = "h3",
  className,
  disabled,
  onSave,
}: {
  title: string
  /** What is being named, for the labels. */
  what: "video" | "clip"
  as?: "h1" | "h3"
  className?: string
  /** The title cannot be changed yet: the pencil is there and does nothing. */
  disabled?: boolean
  /** Keeps the new title; answers whether it was kept. */
  onSave: (name: string) => Promise<boolean>
}) {
  const [naming, setNaming] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const t = useTranslations("clipper.editableTitle")

  if (naming === null) {
    return (
      <Heading className={cn("flex items-start gap-1 break-words", className)}>
        <span className="min-w-0">{title}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          className="mt-0.5 shrink-0"
          aria-label={t("rename", { title })}
          disabled={disabled}
          onClick={() => setNaming(title)}
        >
          <PencilSimpleIcon />
        </Button>
      </Heading>
    )
  }

  async function save(name: string) {
    setSaving(true)
    const kept = await onSave(name)
    setSaving(false)
    if (kept) setNaming(null)
  }

  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        void save(naming)
      }}
    >
      <Input
        value={naming}
        onChange={(event) => setNaming(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setNaming(null)
        }}
        maxLength={MAX_TITLE_LENGTH}
        aria-label={t(`titleOf.${what}`)}
        autoFocus
        disabled={saving}
      />
      <Button type="submit" size="icon-sm" aria-label={t("keep")} disabled={saving || !naming.trim()}>
        <CheckIcon />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("leave")} onClick={() => setNaming(null)}>
        <XIcon />
      </Button>
    </form>
  )
}
