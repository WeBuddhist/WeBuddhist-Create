"use client"

import { useId, useState } from "react"
import { useMutation } from "@tanstack/react-query"

import { PaintBrushIcon, PencilSimpleIcon, TrashIcon, WarningCircleIcon } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/components/publish/unwrap"
import { removeCharacterAction, saveCharacterAction } from "@/app/studio/script/actions"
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

const roleLabel = (role: CastMember["role"]) => CHARACTER_ROLES.find((entry) => entry.key === role)?.label ?? role

export function CharacterCard({ scriptId, member, mine, drawable, onDraw, drawing, onError }: Props) {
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
          {roleLabel(member.role)}
        </Badge>
        <SheetStatus member={member} />
      </header>

      {member.sheet?.url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed link to the creator's own bucket, good for an hour.
        <img
          src={member.sheet.url}
          alt={`Design sheet of ${member.name}`}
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
              <span className="font-medium text-foreground">The same in every picture:</span> {member.features}
            </p>
          ) : null}
        </div>
      )}

      {member.earlierSheets.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">
            {member.earlierSheets.length === 1 ? "One earlier sheet" : `${member.earlierSheets.length} earlier sheets`}
          </summary>
          <ul className="mt-2 grid grid-cols-3 gap-2">
            {member.earlierSheets.map((sheet, index) =>
              sheet.url ? (
                <li key={sheet.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- as above. */}
                  <img
                    src={sheet.url}
                    alt={`Earlier sheet ${index + 1} of ${member.name}`}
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
              {member.sheet ? "Draw again" : "Draw the sheet"}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(true)}>
            <PencilSimpleIcon data-icon="inline-start" />
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || remove.isPending}
            onClick={() => remove.mutate()}
            aria-label={`Remove ${member.name}`}
          >
            {remove.isPending ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
            Remove
          </Button>
        </div>
      ) : null}
    </article>
  )
}

function SheetStatus({ member }: { member: CharacterView }) {
  switch (member.sheetStatus) {
    case "drawing":
      return (
        <Badge variant="secondary" className="font-normal">
          <Spinner className="size-3" /> Being drawn
        </Badge>
      )
    case "drawn":
      return (
        <Badge variant="secondary" className="font-normal">
          Drawn
        </Badge>
      )
    case "failed":
      return (
        <Badge variant="destructive" className="font-normal">
          Not drawn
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
      aria-label={member ? `Edit ${member.name}` : "Add to the cast"}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
            <Input
              id={`${id}-name`}
              value={words.name}
              onChange={(event) => setWords({ ...words, name: event.target.value })}
              maxLength={MAX_CHARACTER_NAME_LENGTH}
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-role`}>Kind</FieldLabel>
            <Select value={words.role} onValueChange={(role) => setWords({ ...words, role: role as CastMember["role"] })}>
              <SelectTrigger id={`${id}-role`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {CHARACTER_ROLES.map((role) => (
                    <SelectItem key={role.key} value={role.key}>
                      {role.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${id}-description`}>How it looks</FieldLabel>
          <Textarea
            id={`${id}-description`}
            value={words.description}
            onChange={(event) => setWords({ ...words, description: event.target.value })}
            maxLength={MAX_CHARACTER_TEXT_LENGTH}
            rows={4}
            required
            aria-describedby={`${id}-description-help`}
          />
          <FieldDescription id={`${id}-description-help`}>
            Only what is seen: age, build, face, hair, clothes and their colours. Say what is there, not what is not.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-features`}>The same in every picture</FieldLabel>
          <Textarea
            id={`${id}-features`}
            value={words.features}
            onChange={(event) => setWords({ ...words, features: event.target.value })}
            maxLength={MAX_CHARACTER_TEXT_LENGTH}
            rows={3}
            aria-describedby={`${id}-features-help`}
          />
          <FieldDescription id={`${id}-features-help`}>
            Three to six things, each placed: a mala on the left wrist, a patch on the right knee.
          </FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={save.isPending}>
          {save.isPending ? <Spinner data-icon="inline-start" /> : null}
          {member ? "Save" : "Add"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={save.isPending} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
