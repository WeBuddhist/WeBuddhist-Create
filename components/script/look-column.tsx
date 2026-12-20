"use client"

import { useId, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"

import { CheckIcon, LockOpenIcon, PencilSimpleIcon, PlusIcon, SparkleIcon } from "@/components/icons"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/components/publish/unwrap"
import { CharacterCard, MemberForm } from "@/components/script/character-card"
import { addCharacterAction, approveLookAction, reopenLookAction, saveLookAction } from "@/app/studio/script/actions"
import type { ScriptView } from "@/lib/scripts"
import { FORMATS, MAX_CHARACTERS, MAX_PALETTE_LENGTH, MAX_STYLE_LENGTH, type Format } from "@/lib/script/rules"

/* The Characters column of the board: the look (style, palette, shape)
   at the top, then the cast. The look is proposed by the cast agent from
   the plan and the script, edited by the creator, and approved; approving
   it fixes the style and lets the sheets be drawn. Until a sheet is
   drawn it can be opened again. Each member is a card; the owner can add
   one, and the list can hold MAX_CHARACTERS. */

type Props = {
  script: ScriptView
  /** Whether this deployment can draw pictures. */
  drawing: boolean
  onError: (message: string | null) => void
}

const FORMAT_LABELS: Record<Format, string> = { "16:9": "Wide (16:9)", "9:16": "Tall (9:16)", "1:1": "Square (1:1)" }

async function post(url: string): Promise<void> {
  const response = await fetch(url, { method: "POST" })
  if (response.ok) return
  const body = (await response.json().catch(() => null)) as { message?: string } | null
  throw new Error(
    body?.message ?? (response.status === 503 ? "Pictures cannot be made on this deployment." : "That did not work. Try again."),
  )
}

export function LookColumn({ script, drawing, onError }: Props) {
  const router = useRouter()
  const { look } = script
  const [editingLook, setEditingLook] = useState(false)
  const [adding, setAdding] = useState(false)
  const [drawingIds, setDrawingIds] = useState<string[]>([])

  const propose = useMutation({
    mutationFn: () => post(`/api/scripts/${script.id}/cast`),
    onMutate: () => onError(null),
    onSuccess: () => router.refresh(),
    onError: (failure) => onError(failure.message),
  })
  const approve = useMutation({
    mutationFn: () => unwrap(approveLookAction(script.id)),
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
  const reopen = useMutation({
    mutationFn: () => unwrap(reopenLookAction(script.id)),
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
  const draw = useMutation({
    mutationFn: (characterId: string) => post(`/api/scripts/${script.id}/characters/${characterId}/draw`),
    onMutate: (characterId) => {
      onError(null)
      setDrawingIds((ids) => [...ids, characterId])
    },
    onSettled: (_result, _error, characterId) => setDrawingIds((ids) => ids.filter((id) => id !== characterId)),
    onSuccess: () => router.refresh(),
    onError: (failure) => onError(failure.message),
  })

  const approved = look.approvedAt !== null
  const proposed = look.style !== null

  return (
    <div className="flex flex-col gap-4">
      {proposed ? (
        <section aria-labelledby="look-heading" className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="look-heading" className="font-heading font-medium">
              The look
            </h3>
            {script.mine && !editingLook ? (
              approved ? (
                look.drawn ? null : (
                  <Button size="sm" variant="ghost" disabled={reopen.isPending} onClick={() => reopen.mutate()}>
                    {reopen.isPending ? <Spinner data-icon="inline-start" /> : <LockOpenIcon data-icon="inline-start" />}
                    Reopen
                  </Button>
                )
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setEditingLook(true)}>
                  <PencilSimpleIcon data-icon="inline-start" />
                  Edit
                </Button>
              )
            ) : null}
          </div>
          {editingLook ? (
            <LookForm script={script} onDone={() => setEditingLook(false)} onError={onError} />
          ) : (
            <dl className="flex flex-col gap-2">
              <div>
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Style</dt>
                <dd className="text-pretty break-words whitespace-pre-line">{look.style}</dd>
              </div>
              {look.palette ? (
                <div>
                  <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Palette</dt>
                  <dd className="text-pretty break-words whitespace-pre-line">{look.palette}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Shape</dt>
                <dd>{FORMAT_LABELS[look.format]}</dd>
              </div>
            </dl>
          )}
          {script.mine && !editingLook ? (
            approved ? (
              <p className="text-xs text-muted-foreground">
                Approved. The sheets are drawn in this style{look.drawn ? ", and it stays now that one has been" : ""}.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate()}>
                  {approve.isPending ? <Spinner data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
                  Approve the look
                </Button>
                <Button size="sm" variant="ghost" disabled={propose.isPending} onClick={() => propose.mutate()}>
                  {propose.isPending ? <Spinner data-icon="inline-start" /> : <SparkleIcon data-icon="inline-start" />}
                  Propose again
                </Button>
              </div>
            )
          ) : null}
        </section>
      ) : script.mine ? (
        <section aria-labelledby="look-heading" className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
          <h3 id="look-heading" className="font-heading font-medium">
            The look
          </h3>
          <p className="text-pretty text-muted-foreground">
            How the pictures are to be made, and who is in them. The studio reads the plan and the script and proposes a style, a palette
            and the cast; you change what you like and approve it before anything is drawn.
          </p>
          <div>
            <Button size="sm" disabled={propose.isPending || !script.brief} onClick={() => propose.mutate()}>
              {propose.isPending ? <Spinner data-icon="inline-start" /> : <SparkleIcon data-icon="inline-start" />}
              Propose the look
            </Button>
          </div>
          {propose.isPending ? (
            <p role="status" className="text-xs text-muted-foreground">
              This takes a minute or so.
            </p>
          ) : null}
          {script.brief ? null : (
            <p className="text-xs text-muted-foreground">This script has no plan to propose from. Add the cast by hand below.</p>
          )}
        </section>
      ) : null}

      {approved && !drawing && script.mine ? (
        <Alert>
          <AlertDescription>Pictures cannot be drawn on this deployment. The cast and its words are kept all the same.</AlertDescription>
        </Alert>
      ) : null}

      {look.characters.length === 0 && !script.mine ? <p className="text-sm text-muted-foreground">No cast yet.</p> : null}
      {look.characters.map((member) => (
        <CharacterCard
          key={member.id}
          scriptId={script.id}
          member={member}
          mine={script.mine}
          drawable={approved && drawing}
          onDraw={(characterId) => draw.mutate(characterId)}
          drawing={drawingIds.includes(member.id)}
          onError={onError}
        />
      ))}

      {script.mine ? (
        adding ? (
          <div className="rounded-lg border p-4">
            <MemberForm
              onSave={(words) => unwrap(addCharacterAction(script.id, words))}
              onDone={() => setAdding(false)}
              onError={onError}
            />
          </div>
        ) : look.characters.length < MAX_CHARACTERS ? (
          <div>
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              <PlusIcon data-icon="inline-start" />
              Add to the cast
            </Button>
          </div>
        ) : null
      ) : null}
    </div>
  )
}

function LookForm({ script, onDone, onError }: { script: ScriptView; onDone: () => void; onError: (message: string | null) => void }) {
  const id = useId()
  const [style, setStyle] = useState(script.look.style ?? "")
  const [palette, setPalette] = useState(script.look.palette ?? "")
  const [format, setFormat] = useState<Format>(script.look.format)
  const save = useMutation({
    mutationFn: () => unwrap(saveLookAction(script.id, { style, palette, format })),
    onMutate: () => onError(null),
    onSuccess: onDone,
    onError: (failure) => onError(failure.message),
  })
  return (
    <form
      className="flex flex-col gap-4"
      aria-label="Edit the look"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-style`}>Style</FieldLabel>
          <Textarea
            id={`${id}-style`}
            value={style}
            onChange={(event) => setStyle(event.target.value)}
            maxLength={MAX_STYLE_LENGTH}
            rows={5}
            required
            aria-describedby={`${id}-style-help`}
          />
          <FieldDescription id={`${id}-style-help`}>
            The medium and its texture, the line, the light. Describe the marks rather than naming a genre.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-palette`}>Palette</FieldLabel>
          <Textarea
            id={`${id}-palette`}
            value={palette}
            onChange={(event) => setPalette(event.target.value)}
            maxLength={MAX_PALETTE_LENGTH}
            rows={2}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-format`}>Shape of the pictures</FieldLabel>
          <Select value={format} onValueChange={(value) => setFormat(value as Format)}>
            <SelectTrigger id={`${id}-format`} className="w-full sm:w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {FORMATS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {FORMAT_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <FieldDescription>The shape of the video. Every picture of the story is drawn to it.</FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={save.isPending}>
          {save.isPending ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={save.isPending} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
