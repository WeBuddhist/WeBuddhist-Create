"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import { useMutation } from "@tanstack/react-query"

import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  CopySimpleIcon,
  PenNibIcon,
  PencilSimpleIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { LocalTime } from "@/components/local-time"
import { unwrap } from "@/components/publish/unwrap"
import { Board } from "@/components/script/board"
import { BriefSummary } from "@/components/script/brief-card"
import { CopyMenu } from "@/components/script/copy-menu"
import { useDurationText } from "@/components/script/duration"
import { ShareDialog } from "@/components/script/share-dialog"
import { useScript } from "@/components/script/use-script"
import { copyScriptAction, deleteScriptAction, saveScriptAction } from "@/app/[locale]/studio/script/actions"
import type { ScriptView } from "@/lib/scripts"
import { countWords, MAX_BODY_LENGTH, MAX_TITLE_LENGTH, spokenSeconds } from "@/lib/script/rules"

/* One script, as its page shows it. What that is depends on where the
   script stands:

   - still being planned or written: a note that says so, and the page
     keeps asking until it is done (useScript);
   - planned and not written: the plan, and the way to the Write page to
     go on with it;
   - not written: why, what was asked for, and a way to ask again;
   - written: the board (components/script/board.tsx): the plan, the
     script with its sources, the look and the cast with their
     sheets, and the storyboard with the scenes and their voice-over; and for
     its owner the means to share, edit, copy and delete it. Anyone else
     reading a shared script sees the same board without the buttons,
     and can take a copy of their own to work on. */
export function ScriptReader({
  script: initial,
  drawing = false,
  speaking = false,
  storybooks = [],
}: {
  script: ScriptView
  /** Whether this deployment can draw pictures. */
  drawing?: boolean
  /** Whether this deployment can record a voice-over. */
  speaking?: boolean
  /** The storybooks its owner has made from it. */
  storybooks?: { id: string; title: string }[]
}) {
  const t = useTranslations("script.scriptReader")
  const actions = useTranslations("common.actions")
  const durationText = useDurationText()
  const script = useScript(initial)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  if (script.status === "generating") {
    const planning = !script.brief
    return (
      <Frame title={planning ? t("generating.planTitle") : t("generating.scriptTitle")}>
        <div role="status" className="flex items-start gap-3 rounded-lg border p-4 text-sm">
          <Spinner className="mt-0.5" />
          <p className="text-pretty">{planning ? t("generating.planBody") : t("generating.scriptBody")}</p>
        </div>
        <Asked script={script} />
      </Frame>
    )
  }

  if (script.status === "briefed") {
    return (
      <Frame title={t("briefed.title")}>
        <Asked script={script} />
        {script.brief ? (
          <section aria-labelledby="brief-heading" className="flex flex-col gap-3 rounded-lg border p-4">
            <h2 id="brief-heading" className="font-heading text-sm font-medium">
              {t("briefed.plan")}
            </h2>
            <BriefSummary brief={script.brief} />
          </section>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button render={<Link href={`/studio/script?resume=${script.id}`} />} nativeButton={false}>
            <PenNibIcon data-icon="inline-start" />
            {t("briefed.goOn")}
          </Button>
          <DeleteButton scriptId={script.id} onError={setError} />
        </div>
      </Frame>
    )
  }

  if (script.status === "failed") {
    return (
      <Frame title={script.brief ? t("failed.scriptTitle") : t("failed.planTitle")}>
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertTitle>{t("failed.alert")}</AlertTitle>
          <AlertDescription>{error ?? script.errorMessage}</AlertDescription>
        </Alert>
        <Asked script={script} />
        <div className="flex flex-wrap gap-2">
          <Button
            render={<Link href={script.brief ? `/studio/script?resume=${script.id}` : `/studio/script?again=${script.id}`} />}
            nativeButton={false}
          >
            <ArrowClockwiseIcon data-icon="inline-start" />
            {actions("tryAgain")}
          </Button>
          <DeleteButton scriptId={script.id} onError={setError} />
        </div>
      </Frame>
    )
  }

  const words = countWords(script.body)
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-heading font-semibold tracking-tight text-balance break-words">{script.title}</h1>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
            {script.mine ? null : (
              <>
                <span>{t("by", { author: script.authorName })}</span>
                <span aria-hidden>·</span>
              </>
            )}
            <span>{t("writtenFor", { duration: durationText(script.durationSeconds) })}</span>
            {words ? (
              <>
                <span aria-hidden>·</span>
                <span className="tabular-nums">{t("length", { words, duration: durationText(spokenSeconds(words)) })}</span>
              </>
            ) : null}
            <span aria-hidden>·</span>
            <LocalTime iso={script.createdAt} />
          </p>
        </div>
        <Asked script={script} />
        <Revisions script={script} />
        {script.shared && script.tags.length > 0 ? (
          <ul aria-label={t("tags")} className="flex flex-wrap gap-1.5">
            {script.tags.map((tag) => (
              <li key={tag}>
                <Badge
                  variant="secondary"
                  className="font-normal"
                  render={<Link href={`/studio/script/directory?tag=${encodeURIComponent(tag)}`} />}
                >
                  {tag}
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
        {editing ? null : (
          <div className="flex flex-wrap gap-2">
            {script.mine ? <ShareDialog script={script} /> : <StartFromButton scriptId={script.id} onError={setError} />}
            <CopyMenu script={script} />
            {script.mine ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setError(null)
                    setEditing(true)
                  }}
                >
                  <PencilSimpleIcon data-icon="inline-start" />
                  {actions("edit")}
                </Button>
                <DeleteButton scriptId={script.id} onError={setError} />
              </>
            ) : null}
          </div>
        )}
      </header>

      {error ? (
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertTitle>{t("error")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {editing ? (
        <Editor script={script} onDone={() => setEditing(false)} onError={setError} />
      ) : (
        <Board script={script} drawing={drawing} speaking={speaking} storybooks={storybooks} onError={setError} />
      )}
    </div>
  )
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-heading font-semibold tracking-tight">{title}</h1>
      {children}
    </div>
  )
}

/** The scripts this one was revised from and into: its owner's own, so nobody else is shown them. */
function Revisions({ script }: { script: ScriptView }) {
  const t = useTranslations("script.scriptReader")
  if (!script.revisedFromId && script.revisedIntoIds.length === 0) return null
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      {script.revisedFromId ? (
        <Link href={`/studio/script/${script.revisedFromId}`} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
          {t("revisions.from")}
          <ArrowRightIcon />
        </Link>
      ) : null}
      {script.revisedIntoIds.map((id, index) => (
        <Link key={id} href={`/studio/script/${id}`} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
          {script.revisedIntoIds.length === 1 ? t("revisions.into") : t("revisions.numbered", { number: index + 1 })}
          <ArrowRightIcon />
        </Link>
      ))}
    </p>
  )
}

/** What the script's owner asked for. Nobody else is shown it. */
function Asked({ script }: { script: ScriptView }) {
  const t = useTranslations("script.scriptReader")
  const durationText = useDurationText()
  if (!script.prompt) return null
  return (
    <section aria-labelledby="asked-heading" className="flex max-w-prose flex-col gap-2">
      <h2 id="asked-heading" className="font-heading text-sm font-medium">
        {t("asked.title")}
      </h2>
      <p className="border-s-2 ps-3 text-sm break-words whitespace-pre-line text-muted-foreground">{script.prompt}</p>
      {script.status === "ready" ? null : (
        <p className="text-xs text-muted-foreground">{t("asked.length", { duration: durationText(script.durationSeconds) })}</p>
      )}
    </section>
  )
}

/* The script as its owner edits it: the title and the Markdown itself,
   marks included, since a mark is what ties a sentence to its passage. The
   count under it is of the words as they stand, so cutting to length can
   be watched. Saving re-renders the page with what was saved. */
function Editor({ script, onDone, onError }: { script: ScriptView; onDone: () => void; onError: (message: string | null) => void }) {
  const t = useTranslations("script.scriptReader")
  const actions = useTranslations("common.actions")
  const durationText = useDurationText()
  const [title, setTitle] = useState(script.title)
  const [body, setBody] = useState(script.body)
  const save = useMutation({
    mutationFn: () => unwrap(saveScriptAction(script.id, { title, body })),
    onMutate: () => onError(null),
    onSuccess: onDone,
    onError: (failure) => onError(failure.message),
  })
  const words = countWords(body)
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="script-title">{t("editor.title")}</FieldLabel>
          <Input id="script-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={MAX_TITLE_LENGTH} required />
        </Field>
        <Field>
          <FieldLabel htmlFor="script-body">{t("editor.script")}</FieldLabel>
          <Textarea
            id="script-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={MAX_BODY_LENGTH}
            rows={18}
            lang={script.language ?? undefined}
            aria-describedby="script-body-help"
            className="min-h-96 text-sm leading-relaxed"
          />
          <FieldDescription id="script-body-help">
            {t.rich("editor.help", {
              counted: words ? "yes" : "no",
              words: words ?? 0,
              spoken: durationText(spokenSeconds(words ?? 0)),
              written: durationText(script.durationSeconds),
              count: (chunks) => <span className="tabular-nums">{chunks}</span>,
            })}
          </FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Spinner data-icon="inline-start" /> : null}
          {actions("save")}
        </Button>
        <Button type="button" variant="ghost" disabled={save.isPending} onClick={onDone}>
          {actions("cancel")}
        </Button>
      </div>
    </form>
  )
}

/* A shared script is its author's: another creator who wants to change it
   takes a private copy, text and sources both, and is brought to it. */
function StartFromButton({ scriptId, onError }: { scriptId: string; onError: (message: string | null) => void }) {
  const t = useTranslations("script.scriptReader")
  const start = useMutation({
    mutationFn: () => unwrap(copyScriptAction(scriptId)),
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
  // Copied, the page is about to change to the copy; the button stays busy until it does.
  const starting = start.isPending || start.isSuccess
  return (
    <Button disabled={starting} onClick={() => start.mutate()}>
      {starting ? <Spinner data-icon="inline-start" /> : <CopySimpleIcon data-icon="inline-start" />}
      {t("startFrom")}
    </Button>
  )
}

function DeleteButton({ scriptId, onError }: { scriptId: string; onError: (message: string) => void }) {
  const t = useTranslations("script.scriptReader")
  const actions = useTranslations("common.actions")
  const remove = useMutation({
    mutationFn: () => unwrap(deleteScriptAction(scriptId)),
    onError: (failure) => onError(failure.message),
  })
  // Deleted, the page is about to change to the list; the button stays busy until it does.
  const removing = remove.isPending || remove.isSuccess
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" disabled={removing} />}>
        {removing ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
        {actions("delete")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("delete.title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("delete.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("delete.keep")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => remove.mutate()}>
            {actions("delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
