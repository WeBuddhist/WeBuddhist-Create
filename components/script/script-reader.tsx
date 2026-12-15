"use client"

import { useState } from "react"
import Link from "next/link"
import { useMutation } from "@tanstack/react-query"
import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  CaretDownIcon,
  CopyIcon,
  CopySimpleIcon,
  FilmStripIcon,
  PencilSimpleIcon,
  PenNibIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"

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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { LocalTime } from "@/components/local-time"
import { unwrap } from "@/components/publish/unwrap"
import { BriefSummary } from "@/components/script/brief-card"
import { ReviewCard } from "@/components/script/review-card"
import { Scenes } from "@/components/script/scenes"
import { ScriptText } from "@/components/script/script-text"
import { ShareDialog } from "@/components/script/share-dialog"
import { Sources } from "@/components/script/sources"
import { useScript } from "@/components/script/use-script"
import { copyScriptAction, deleteScriptAction, saveScriptAction } from "@/app/studio/script/actions"
import type { ScriptView } from "@/lib/scripts"
import {
  countWords,
  durationLabel,
  MAX_BODY_LENGTH,
  MAX_TITLE_LENGTH,
  plainText,
  scenes,
  scenesAsText,
  spokenSeconds,
} from "@/lib/script/rules"

/* One script, as its page shows it. What that is depends on where the
   script stands:

   - still being planned or written: a note that says so, and the page
     keeps asking until it is done (useScript);
   - planned and not written: the plan, and the way to the Write page to
     go on with it;
   - not written: why, what was asked for, and a way to ask again;
   - written: the script set for reading, or as the scenes of a video
     (components/script/scenes.tsx), the plan it was written from, the
     passages it cites and the review beside it, and for its owner the
     means to share, edit, copy and delete it. Anyone else reading a
     shared script sees the text, its plan, its sources and whose it is,
     and can take a copy of their own to work on. */
export function ScriptReader({ script: initial }: { script: ScriptView }) {
  const script = useScript(initial)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [view, setView] = useState<"script" | "scenes">("script")

  if (script.status === "generating") {
    const planning = !script.brief
    return (
      <Frame title={planning ? "Your story is being planned" : "Your script is being written"}>
        <div role="status" className="flex items-start gap-3 border p-4 text-sm">
          <Spinner className="mt-0.5" />
          <p className="text-pretty">
            This can take a few minutes. The page shows the {planning ? "plan" : "script"} as soon as it is ready, and you do not have to
            wait here: it will be in My scripts.
          </p>
        </div>
        <Asked script={script} />
      </Frame>
    )
  }

  if (script.status === "briefed") {
    return (
      <Frame title="Your story is planned, and not yet written">
        <Asked script={script} />
        {script.brief ? (
          <section aria-labelledby="brief-heading" className="flex flex-col gap-3 border p-4">
            <h2 id="brief-heading" className="font-heading text-sm font-medium">
              The plan
            </h2>
            <BriefSummary brief={script.brief} />
          </section>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button render={<Link href={`/studio/script?resume=${script.id}`} />} nativeButton={false}>
            <PenNibIcon data-icon="inline-start" />
            Go on with this story
          </Button>
          <DeleteButton scriptId={script.id} onError={setError} />
        </div>
      </Frame>
    )
  }

  if (script.status === "failed") {
    return (
      <Frame title={script.brief ? "This script was not written" : "This story was not planned"}>
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertTitle>The run did not finish</AlertTitle>
          <AlertDescription>{error ?? script.errorMessage}</AlertDescription>
        </Alert>
        <Asked script={script} />
        <div className="flex flex-wrap gap-2">
          <Button
            render={<Link href={script.brief ? `/studio/script?resume=${script.id}` : `/studio/script?again=${script.id}`} />}
            nativeButton={false}
          >
            <ArrowClockwiseIcon data-icon="inline-start" />
            Try again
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
                <span>By {script.authorName}</span>
                <span aria-hidden>·</span>
              </>
            )}
            <span>Written for {durationLabel(script.durationSeconds)}</span>
            {words ? (
              <>
                <span aria-hidden>·</span>
                <span className="tabular-nums">
                  {words.toLocaleString("en")} words, about {durationLabel(spokenSeconds(words))} to say
                </span>
              </>
            ) : null}
            <span aria-hidden>·</span>
            <LocalTime iso={script.createdAt} />
          </p>
        </div>
        <Asked script={script} />
        <Revisions script={script} />
        {script.shared && script.tags.length > 0 ? (
          <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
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
            <Button variant="outline" onClick={() => copy(script)}>
              <CopyIcon data-icon="inline-start" />
              Copy text
            </Button>
            <Button variant="outline" onClick={() => copyScenes(script)}>
              <FilmStripIcon data-icon="inline-start" />
              Copy scenes
            </Button>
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
                  Edit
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
          <AlertTitle>That did not work</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {editing ? (
          <Editor script={script} onDone={() => setEditing(false)} onError={setError} />
        ) : (
          <Tabs value={view} onValueChange={(value) => setView(value === "scenes" ? "scenes" : "script")} className="gap-4">
            <TabsList aria-label="How to read the script">
              <TabsTrigger value="script">Script</TabsTrigger>
              <TabsTrigger value="scenes">Scenes</TabsTrigger>
            </TabsList>
            <TabsContent value="script" className="text-base">
              <article lang={script.language ?? undefined}>
                <ScriptText body={script.body} className="max-w-prose" />
              </article>
            </TabsContent>
            <TabsContent value="scenes" className="text-base">
              <article lang={script.language ?? undefined}>
                <Scenes body={script.body} />
              </article>
            </TabsContent>
          </Tabs>
        )}
        {/* Beside the script the plan, the sources and the review keep their place on the screen and
            scroll on their own, so a long list of them does not carry the
            page past the end of the script, and a long script does not
            leave them behind. Under it, on a narrow screen, they are part
            of the page. The padding, taken back by the margin, is the gap
            above them once they are held at the top of the screen, and
            at the sides room for a focus ring, which a box that scrolls
            would otherwise cut off. */}
        <aside className="flex flex-col gap-6 lg:sticky lg:top-0 lg:-mx-1 lg:-my-6 lg:max-h-dvh lg:overflow-y-auto lg:px-1 lg:py-6">
          {script.brief ? (
            <Collapsible render={<section aria-labelledby="brief-heading" />} className="flex flex-col gap-2">
              <CollapsibleTrigger
                render={<Button variant="ghost" size="sm" className="group -ms-2 w-fit font-heading text-sm font-medium" />}
                nativeButton={false}
              >
                <h2 id="brief-heading">The plan</h2>
                <CaretDownIcon data-icon="inline-end" className="transition-transform group-data-[panel-open]:rotate-180" />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <BriefSummary brief={script.brief} />
              </CollapsibleContent>
            </Collapsible>
          ) : null}
          {/* The first source brings its own space above it. */}
          <section aria-labelledby="sources-heading" className="flex flex-col gap-1">
            <h2 id="sources-heading" className="font-heading text-sm font-medium">
              Sources
            </h2>
            <Sources body={script.body} sources={script.sources} />
          </section>
          {script.review ? (
            <section aria-labelledby="review-heading" className="flex flex-col gap-2">
              <h2 id="review-heading" className="font-heading text-sm font-medium">
                Review
              </h2>
              <ReviewCard review={script.review} />
            </section>
          ) : null}
        </aside>
      </div>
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
  if (!script.revisedFromId && script.revisedIntoIds.length === 0) return null
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      {script.revisedFromId ? (
        <Link href={`/studio/script/${script.revisedFromId}`} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
          Revised from an earlier script
          <ArrowRightIcon />
        </Link>
      ) : null}
      {script.revisedIntoIds.map((id, index) => (
        <Link key={id} href={`/studio/script/${id}`} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
          {script.revisedIntoIds.length === 1 ? "Revised into a later script" : `Revision ${index + 1}`}
          <ArrowRightIcon />
        </Link>
      ))}
    </p>
  )
}

/** What the script's owner asked for. Nobody else is shown it. */
function Asked({ script }: { script: ScriptView }) {
  if (!script.prompt) return null
  return (
    <section aria-labelledby="asked-heading" className="flex max-w-prose flex-col gap-2">
      <h2 id="asked-heading" className="font-heading text-sm font-medium">
        What you asked for
      </h2>
      <p className="border-s-2 ps-3 text-sm break-words whitespace-pre-line text-muted-foreground">{script.prompt}</p>
      {script.status === "ready" ? null : <p className="text-xs text-muted-foreground">Length: {durationLabel(script.durationSeconds)}</p>}
    </section>
  )
}

async function copy(script: ScriptView) {
  try {
    await navigator.clipboard.writeText(`${script.title}\n\n${plainText(script.body)}`)
    toast.add({ type: "success", title: "Copied", description: "The script is on your clipboard as plain text, without its source marks." })
  } catch {
    toast.add({ type: "error", title: "Could not copy", description: "The browser did not allow it. Select the text and copy it by hand." })
  }
}

/** The scenes as a table, for a spreadsheet or a video tool that takes one. */
async function copyScenes(script: ScriptView) {
  try {
    await navigator.clipboard.writeText(scenesAsText(script.title, scenes(script.body)))
    toast.add({
      type: "success",
      title: "Copied",
      description:
        "The scenes are on your clipboard as a table: scene, start, end, visual, audio, text, words. Paste it into a spreadsheet or a video tool.",
    })
  } catch {
    toast.add({ type: "error", title: "Could not copy", description: "The browser did not allow it. Open Scenes and copy them by hand." })
  }
}

/* The script as its owner edits it: the title and the Markdown itself,
   marks included, since a mark is what ties a sentence to its passage. The
   count under it is of the words as they stand, so cutting to length can
   be watched. Saving re-renders the page with what was saved. */
function Editor({ script, onDone, onError }: { script: ScriptView; onDone: () => void; onError: (message: string | null) => void }) {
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
          <FieldLabel htmlFor="script-title">Title</FieldLabel>
          <Input id="script-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={MAX_TITLE_LENGTH} required />
        </Field>
        <Field>
          <FieldLabel htmlFor="script-body">Script</FieldLabel>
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
            A mark such as [[p1]] ties the words before it to a source. Take a mark out and its source is no longer listed. The lines
            [Visual: ...], [Audio: ...] and [Text: ...] before a paragraph are the notes of that scene: what is on screen, what is heard
            under the words, and what is written on screen. They are not read aloud.
            {words ? (
              <span className="tabular-nums">
                {" "}
                Now {words.toLocaleString("en")} words, about {durationLabel(spokenSeconds(words))} to say; written for{" "}
                {durationLabel(script.durationSeconds)}.
              </span>
            ) : null}
          </FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
        <Button type="button" variant="ghost" disabled={save.isPending} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

/* A shared script is its author's: another creator who wants to change it
   takes a private copy, text and sources both, and is brought to it. */
function StartFromButton({ scriptId, onError }: { scriptId: string; onError: (message: string | null) => void }) {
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
      Use as a starting point
    </Button>
  )
}

function DeleteButton({ scriptId, onError }: { scriptId: string; onError: (message: string) => void }) {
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
        Delete
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this script?</AlertDialogTitle>
          <AlertDialogDescription>
            The script and its list of sources are removed for good. If it is shared, it leaves the directory; copies other creators made of
            it stay theirs.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => remove.mutate()}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
