"use client"

import { useId, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { useTranslations } from "next-intl"

import { PaintBrushIcon, PencilSimpleIcon, TrashIcon, WarningCircleIcon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/components/publish/unwrap"
import { removeCharacterAction, saveCharacterAction } from "@/app/[locale]/studio/script/actions"
import type { CharacterView } from "@/lib/scripts"
import { CHARACTER_ROLES, MAX_CHARACTER_NAME_LENGTH, MAX_CHARACTER_TEXT_LENGTH, type CastMember } from "@/lib/script/rules"
import { cn } from "@/lib/utils"

/* One member of the cast: a character, a prop or a place. Its words (the
   description a picture is drawn from, and the features every picture
   keeps), its design sheet once drawn, and for the owner the means to
   change the words, draw the sheet (again), and take the member out. The
   earlier sheets stay under the current one: nothing drawn is lost. */

type Props = {
  scriptId: string
  member: CharacterView
  /** Whether the owner may change it. */
  mine: boolean
  /** Whether a sheet can be drawn: the look is approved and this deployment draws. */
  drawable: boolean
  onDraw: (characterId: string) => void
  drawing: boolean
  onError: (message: string | null) => void
}

export function CharacterCard({ scriptId, member, mine, drawable, onDraw, drawing, onError }: Props) {
  const t = useTranslations("script.characterCard")
  const actions = useTranslations("common.actions")
  const [editing, setEditing] = useState(false)
  const remove = useMutation({
    mutationFn: () => unwrap(removeCharacterAction(scriptId, member.id)),
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
  const busy = member.sheetStatus === "drawing" || drawing
  const headingId = `character-${member.id}`

  return (
    <article aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <header className="flex flex-wrap items-center gap-2">
        <h3 id={headingId} className="font-heading font-medium break-words">
          {member.name}
        </h3>
        <Badge variant="outline" className="font-normal">
          {t(`roles.${member.role}`)}
        </Badge>
        <SheetStatus member={member} />
      </header>

      {member.sheet?.url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed link to the creator's own bucket, good for an hour.
        <img
          src={member.sheet.url}
          alt={t("sheetAlt", { name: member.name })}
          width={member.sheet.width ?? undefined}
          height={member.sheet.height ?? undefined}
          className="w-full rounded-md border bg-muted object-contain"
        />
      ) : null}
      {member.errorMessage ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          <span>{member.errorMessage}</span>
        </p>
      ) : null}

      {editing ? (
        <MemberForm
          member={member}
          onSave={(words) => unwrap(saveCharacterAction(scriptId, member.id, words))}
          onDone={() => setEditing(false)}
          onError={onError}
        />
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-pretty break-words whitespace-pre-line">{member.description}</p>
          {member.features ? (
            <p className="text-pretty break-words whitespace-pre-line text-muted-foreground">
              {t.rich("features", {
                features: member.features,
                label: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
              })}
            </p>
          ) : null}
        </div>
      )}

      {member.earlierSheets.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">{t("earlier", { count: member.earlierSheets.length })}</summary>
          <ul className="mt-2 grid grid-cols-3 gap-2">
            {member.earlierSheets.map((sheet, index) =>
              sheet.url ? (
                <li key={sheet.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- as above. */}
                  <img
                    src={sheet.url}
                    alt={t("earlierAlt", { number: index + 1, name: member.name })}
                    className="w-full rounded-md border object-contain"
                  />
                </li>
              ) : null,
            )}
          </ul>
        </details>
      ) : null}

      {mine && !editing ? (
        <div className="flex flex-wrap gap-2">
          {drawable ? (
            <Button size="sm" variant={member.sheet ? "outline" : "default"} disabled={busy} onClick={() => onDraw(member.id)}>
              {busy ? <Spinner data-icon="inline-start" /> : <PaintBrushIcon data-icon="inline-start" />}
              {member.sheet ? t("drawAgain") : t("draw")}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(true)}>
            <PencilSimpleIcon data-icon="inline-start" />
            {actions("edit")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || remove.isPending}
            onClick={() => remove.mutate()}
            aria-label={t("removeLabel", { name: member.name })}
          >
            {remove.isPending ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
            {actions("remove")}
          </Button>
        </div>
      ) : null}
    </article>
  )
}

function SheetStatus({ member }: { member: CharacterView }) {
  const t = useTranslations("script.characterCard")
  switch (member.sheetStatus) {
    case "drawing":
      return (
        <Badge variant="secondary" className="font-normal">
          <Spinner className="size-3" /> {t("status.drawing")}
        </Badge>
      )
    case "drawn":
      return (
        <Badge variant="secondary" className="font-normal">
          {t("status.drawn")}
        </Badge>
      )
    case "failed":
      return (
        <Badge variant="destructive" className="font-normal">
          {t("status.failed")}
        </Badge>
      )
    default:
      return null
  }
}

/* The words of a member, to change or to add. The description is what a
   picture is drawn from; the features are what every picture keeps. */
export function MemberForm({
  member,
  onSave,
  onDone,
  onError,
  className,
}: {
  member?: Pick<CastMember, "name" | "role" | "description" | "features">
  onSave: (words: CastMember) => Promise<unknown>
  onDone: () => void
  onError: (message: string | null) => void
  className?: string
}) {
  const t = useTranslations("script.characterCard")
  const actions = useTranslations("common.actions")
  const id = useId()
  const [words, setWords] = useState<CastMember>(member ?? { name: "", role: "character", description: "", features: "" })
  const save = useMutation({
    mutationFn: () => onSave(words),
    onMutate: () => onError(null),
    onSuccess: onDone,
    onError: (failure) => onError(failure.message),
  })
  return (
    <form
      className={cn("flex flex-col gap-4", className)}
      aria-label={member ? t("form.edit", { name: member.name }) : t("form.add")}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>{t("form.name")}</FieldLabel>
            <Input
              id={`${id}-name`}
              value={words.name}
              onChange={(event) => setWords({ ...words, name: event.target.value })}
              maxLength={MAX_CHARACTER_NAME_LENGTH}
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-role`}>{t("form.kind")}</FieldLabel>
            {/* With its items named, the box shows the kind in the page's language, not the key it is saved under. */}
            <Select
              items={CHARACTER_ROLES.map((role) => ({ value: role.key, label: t(`roles.${role.key}`) }))}
              value={words.role}
              onValueChange={(role) => setWords({ ...words, role: role as CastMember["role"] })}
            >
              <SelectTrigger id={`${id}-role`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {CHARACTER_ROLES.map((role) => (
                    <SelectItem key={role.key} value={role.key}>
                      {t(`roles.${role.key}`)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${id}-description`}>{t("form.looks")}</FieldLabel>
          <Textarea
            id={`${id}-description`}
            value={words.description}
            onChange={(event) => setWords({ ...words, description: event.target.value })}
            maxLength={MAX_CHARACTER_TEXT_LENGTH}
            rows={4}
            required
            aria-describedby={`${id}-description-help`}
          />
          <FieldDescription id={`${id}-description-help`}>{t("form.looksHelp")}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-features`}>{t("form.same")}</FieldLabel>
          <Textarea
            id={`${id}-features`}
            value={words.features}
            onChange={(event) => setWords({ ...words, features: event.target.value })}
            maxLength={MAX_CHARACTER_TEXT_LENGTH}
            rows={3}
            aria-describedby={`${id}-features-help`}
          />
          <FieldDescription id={`${id}-features-help`}>{t("form.sameHelp")}</FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={save.isPending}>
          {save.isPending ? <Spinner data-icon="inline-start" /> : null}
          {member ? actions("save") : t("form.addButton")}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={save.isPending} onClick={onDone}>
          {actions("cancel")}
        </Button>
      </div>
    </form>
  )
}
