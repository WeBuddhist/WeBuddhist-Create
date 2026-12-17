"use client"

import { useId, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import {
  ArrowCounterClockwiseIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  BookOpenIcon,
  PaintBrushIcon,
  PlusIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"
import { cn } from "cn"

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
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/components/publish/unwrap"
import type { SaveState } from "@/components/storybook/autosave"
import { Choices } from "@/components/storybook/choices"
import { bookFonts } from "@/components/storybook/fonts"
import { CoverView, OpeningView, type Whole } from "@/components/storybook/opening"
import { PictureFields } from "@/components/storybook/picture-fields"
import { SaveAsPdf } from "@/components/storybook/save-as-pdf"
import { StyleFields } from "@/components/storybook/style-fields"
import { useBookEditor } from "@/components/storybook/use-book-editor"
import { useCoverWait, usePictures, useStorybook } from "@/components/storybook/use-storybook"
import { deleteStorybookAction } from "@/app/studio/script/storybooks/actions"
import type { StorybookView } from "@/lib/storybooks"
import {
  blankOpening,
  COVER_LAYOUTS,
  LAYOUTS,
  MAX_COVER_NOTES,
  MAX_COVER_TEXT,
  MAX_OPENING_TEXT,
  MAX_OPENINGS,
  PAGE_RATIOS,
  styleOf,
  type Book,
  type Cover,
  type Opening,
} from "@/lib/storybook/rules"

/* The storybook's editor: every page as a thumbnail, the chosen one large,
   and beside it what can be changed: this page, or the look of the whole
   book. The pages are laid out, not drawn freely, so a page cannot be put
   together wrong, and the words stay inside it. Nothing needs saving: each
   change is saved by itself (use-book-editor.ts) and can be undone. */

const COVER = "cover"

const withOpening = (book: Book, id: string, change: (opening: Opening) => Opening): Book => ({
  ...book,
  openings: book.openings.map((opening) => (opening.id === id ? change(opening) : opening)),
})

export function StorybookEditor({ storybook: initial, drawing }: { storybook: StorybookView; drawing: boolean }) {
  const storybook = useStorybook(initial)
  const { book, saving, change, undo, canUndo, flush } = useBookEditor(storybook)
  const pictureOf = usePictures(storybook.pictures)
  const { format, language, style } = book
  const whole = useMemo(() => ({ format, language, style }), [format, language, style])
  const router = useRouter()
  const [chosen, setChosen] = useState(COVER)
  const [fit, setFit] = useState(1)
  const [error, setError] = useState<string | null>(null)

  // A page that is gone, as after undoing the adding of it, leaves the cover chosen.
  const at = book.openings.findIndex((opening) => opening.id === chosen)
  const opening = book.openings[at] ?? null

  const changeCover = (cover: Partial<Cover>, field: string | null) =>
    change((now) => ({ ...now, cover: { ...now.cover, ...cover } }), field && `cover:${field}`)
  const changeOpening = (id: string, next: Partial<Opening>, field: string | null) =>
    change((now) => withOpening(now, id, (before) => ({ ...before, ...next })), field && `${id}:${field}`)

  const add = () => {
    const made = blankOpening(crypto.randomUUID())
    change((now) => ({ ...now, openings: [...now.openings.slice(0, at + 1), made, ...now.openings.slice(at + 1)] }))
    setChosen(made.id)
  }
  const move = (by: -1 | 1) =>
    change((now) => {
      const openings = [...now.openings]
      const [moved] = openings.splice(at, 1)
      openings.splice(at + by, 0, moved)
      return { ...now, openings }
    })
  const remove = () => {
    setChosen(book.openings[at + 1]?.id ?? book.openings[at - 1]?.id ?? COVER)
    change((now) => ({ ...now, openings: now.openings.filter((other) => other.id !== chosen) }))
  }

  const waitForCover = useCoverWait(initial.id)
  const draw = useMutation({
    mutationFn: async (notes: string) => {
      const response = await fetch(`/api/storybooks/${initial.id}/cover`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ notes }),
      })
      if (!response.ok) {
        const answer = (await response.json().catch(() => null)) as { message?: string } | null
        throw new Error(answer?.message ?? "That did not work. Try again.")
      }
      return waitForCover()
    },
    onSuccess: (drawn) => {
      const picture = drawn.coverStatus === "drawn" ? drawn.pictures[drawn.pictures.length - 1] : undefined
      if (picture) changeCover({ pictureId: picture.id, focusX: 50, focusY: 50 }, null)
    },
  })
  const coverProblem = draw.error?.message ?? (draw.isPending ? null : storybook.coverError)

  return (
    <div className={cn("flex flex-col gap-6", bookFonts)}>
      <header className="flex flex-col gap-3">
        {storybook.scriptId ? (
          <Link
            href={`/studio/script/${storybook.scriptId}`}
            className="inline-flex items-center gap-1 self-start text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            <ArrowLeftIcon />
            The story it was made from
          </Link>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
            <h1 className="text-2xl font-heading font-semibold tracking-tight break-words">
              {book.cover.title.trim() || "Untitled storybook"}
            </h1>
            <Saving state={saving} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={async () => {
                await flush()
                router.push(`/studio/script/storybooks/${initial.id}/read`)
              }}
            >
              <BookOpenIcon data-icon="inline-start" />
              Read
            </Button>
            <SaveAsPdf book={book} pictureOf={pictureOf} />
            <Button variant="outline" disabled={!canUndo} onClick={undo}>
              <ArrowCounterClockwiseIcon data-icon="inline-start" />
              Undo
            </Button>
            <DeleteStorybook id={initial.id} onError={setError} />
          </div>
        </div>
      </header>

      {saving.status === "failed" || error ? (
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertTitle>{error ? "That did not work" : "Your last changes are not saved"}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            {error ?? (saving.status === "failed" ? saving.message : null)}
            {error ? null : (
              <Button size="sm" variant="outline" onClick={() => void flush()}>
                Try again
              </Button>
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[9.5rem_minmax(0,1fr)_18rem]">
        <Thumbnails book={book} whole={whole} chosen={opening?.id ?? COVER} pictureOf={pictureOf} onChoose={setChosen} />

        <section aria-label="The page" className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-6 lg:self-start">
          <div className="flex items-center justify-center bg-stage p-3 sm:p-6">
            {opening ? (
              <OpeningView whole={whole} opening={opening} picture={pictureOf(opening.pictureId)} onFit={setFit} />
            ) : (
              <div className="w-full" style={{ maxWidth: `min(26rem, ${PAGE_RATIOS[book.format] * 70}svh)` }}>
                <CoverView whole={whole} cover={book.cover} picture={pictureOf(book.cover.pictureId)} onFit={setFit} />
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <p className="me-auto text-sm text-muted-foreground tabular-nums">
              {opening ? `Page ${at + 1} of ${book.openings.length}` : "Cover"}
            </p>
            {opening ? (
              <>
                <Button size="icon-sm" variant="ghost" disabled={at === 0} onClick={() => move(-1)} aria-label="Move this page earlier">
                  <ArrowUpIcon />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={at === book.openings.length - 1}
                  onClick={() => move(1)}
                  aria-label="Move this page later"
                >
                  <ArrowDownIcon />
                </Button>
                <Button size="sm" variant="ghost" disabled={book.openings.length === 1} onClick={remove}>
                  <TrashIcon data-icon="inline-start" />
                  Remove
                </Button>
              </>
            ) : null}
            <Button size="sm" variant="outline" disabled={book.openings.length >= MAX_OPENINGS} onClick={add}>
              <PlusIcon data-icon="inline-start" />
              Add a page after
            </Button>
          </div>
          {fit < 0.995 && (opening === null || opening.layout !== "picture") ? (
            <p className="text-xs text-pretty text-muted-foreground">
              The words are shown smaller than you chose, so that they fit. Shorten them, or move some to a new page.
            </p>
          ) : null}
        </section>

        <Tabs defaultValue="page" className="min-w-0">
          <TabsList className="w-full">
            <TabsTrigger value="page">{opening ? "This page" : "Cover"}</TabsTrigger>
            <TabsTrigger value="book">Whole book</TabsTrigger>
          </TabsList>
          <TabsContent value="page" className="pt-4">
            {opening ? (
              <OpeningFields key={opening.id} book={book} opening={opening} storybook={storybook} onChange={changeOpening} />
            ) : (
              <CoverFields
                cover={book.cover}
                storybook={storybook}
                onChange={changeCover}
                drawable={drawing && storybook.scriptId !== null}
                busy={draw.isPending || storybook.coverStatus === "drawing"}
                problem={coverProblem}
                onDraw={draw.mutate}
              />
            )}
          </TabsContent>
          <TabsContent value="book" className="pt-4">
            <StyleFields
              style={book.style}
              onChange={(next, field) => change((now) => ({ ...now, style: { ...now.style, ...next } }), field && `book:${field}`)}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}

const SAVE_WORDS = { saved: "Saved", waiting: "Saving…", saving: "Saving…", failed: "Not saved" } as const

function Saving({ state }: { state: SaveState }) {
  return (
    <span role="status" className="text-xs text-muted-foreground">
      {SAVE_WORDS[state.status]}
    </span>
  )
}

/* ---------- the pages ---------- */

/** How wide an opening is drawn before it is made a thumbnail, so that its words are never set too small for the browser. */
const DRAWN_WIDTH = 720
const THUMB_WIDTH = 136

function Thumbnails({
  book,
  whole,
  chosen,
  pictureOf,
  onChoose,
}: {
  book: Book
  whole: Whole
  chosen: string
  pictureOf: ReturnType<typeof usePictures>
  onChoose: (id: string) => void
}) {
  const ratio = PAGE_RATIOS[book.format]
  const height = Math.round(THUMB_WIDTH / (ratio * 2))
  return (
    <nav aria-label="Pages of the storybook" className="min-w-0">
      <ol className="flex gap-3 overflow-x-auto p-1 lg:max-h-[calc(100svh-8rem)] lg:flex-col lg:overflow-y-auto">
        <Thumbnail label="Cover" current={chosen === COVER} width={height * ratio} height={height} onChoose={() => onChoose(COVER)}>
          <CoverView whole={whole} cover={book.cover} picture={pictureOf(book.cover.pictureId)} />
        </Thumbnail>
        {book.openings.map((opening, index) => (
          <Thumbnail
            key={opening.id}
            label={`Page ${index + 1}`}
            current={chosen === opening.id}
            width={THUMB_WIDTH}
            height={height}
            onChoose={() => onChoose(opening.id)}
          >
            <OpeningView whole={whole} opening={opening} picture={pictureOf(opening.pictureId)} />
          </Thumbnail>
        ))}
      </ol>
    </nav>
  )
}

function Thumbnail({
  label,
  current,
  width,
  height,
  onChoose,
  children,
}: {
  label: string
  current: boolean
  width: number
  height: number
  onChoose: () => void
  children: React.ReactNode
}) {
  const drawn = (DRAWN_WIDTH * width) / THUMB_WIDTH
  return (
    <li className="shrink-0">
      <button
        type="button"
        aria-current={current ? "page" : undefined}
        onClick={onChoose}
        className="group flex flex-col gap-1 text-xs text-muted-foreground outline-none aria-[current=page]:text-foreground"
      >
        <span
          aria-hidden
          className="block overflow-hidden outline-1 outline-border group-hover:outline-foreground/40 group-focus-visible:outline-2 group-focus-visible:outline-ring group-aria-[current=page]:outline-2 group-aria-[current=page]:outline-primary"
          style={{ width, height }}
        >
          <span className="block origin-top-left" style={{ width: drawn, transform: `scale(${width / drawn})` }}>
            {children}
          </span>
        </span>
        {label}
      </button>
    </li>
  )
}

/* ---------- what can be changed ---------- */

function OpeningFields({
  book,
  opening,
  storybook,
  onChange,
}: {
  book: Book
  opening: Opening
  storybook: StorybookView
  onChange: (id: string, change: Partial<Opening>, field: string | null) => void
}) {
  const id = useId()
  const own = Object.keys(opening.style).length > 0
  return (
    <div className="flex flex-col gap-6">
      <Choices
        legend="Layout"
        className="grid grid-cols-2"
        options={LAYOUTS.map(({ key, label }) => ({ value: key, label }))}
        value={opening.layout}
        onChange={(layout) => onChange(opening.id, { layout }, null)}
      />
      {opening.layout === "picture" ? null : (
        <Field>
          <FieldLabel htmlFor={`${id}-text`}>Words</FieldLabel>
          <Textarea
            id={`${id}-text`}
            value={opening.text}
            onChange={(event) => onChange(opening.id, { text: event.target.value }, "text")}
            maxLength={MAX_OPENING_TEXT}
            rows={7}
            lang={book.language ?? undefined}
            dir="auto"
            className="max-h-80 text-sm leading-relaxed"
          />
        </Field>
      )}
      {opening.layout === "words" ? null : (
        <PictureFields placed={opening} pictures={storybook.pictures} onChange={(change, field) => onChange(opening.id, change, field)} />
      )}
      {opening.layout === "picture" ? null : (
        <details className="border-t pt-4">
          <summary className="cursor-pointer text-xs font-medium">A look of its own for this page</summary>
          <div className="flex flex-col gap-4 pt-4">
            <StyleFields
              style={styleOf(book.style, opening)}
              onChange={(change, field) => onChange(opening.id, { style: { ...opening.style, ...change } }, field)}
            />
            {own ? (
              <Button size="sm" variant="outline" className="self-start" onClick={() => onChange(opening.id, { style: {} }, null)}>
                Use the book&apos;s look
              </Button>
            ) : null}
          </div>
        </details>
      )}
    </div>
  )
}

const COVER_LINES = [
  { key: "title", label: "Title" },
  { key: "subtitle", label: "Line under the title" },
  { key: "author", label: "Author" },
] as const

function CoverFields({
  cover,
  storybook,
  onChange,
  drawable,
  busy,
  problem,
  onDraw,
}: {
  cover: Cover
  storybook: StorybookView
  onChange: (change: Partial<Cover>, field: string | null) => void
  drawable: boolean
  busy: boolean
  problem: string | null
  onDraw: (notes: string) => void
}) {
  const id = useId()
  const [notes, setNotes] = useState("")
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        {COVER_LINES.map(({ key, label }) => (
          <Field key={key}>
            <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
            <Input
              id={`${id}-${key}`}
              value={cover[key]}
              onChange={(event) => onChange({ [key]: event.target.value }, key)}
              maxLength={MAX_COVER_TEXT}
              dir="auto"
            />
          </Field>
        ))}
      </div>
      <Choices
        legend="Layout"
        className="grid"
        options={COVER_LAYOUTS.map(({ key, label }) => ({ value: key, label }))}
        value={cover.layout}
        onChange={(layout) => onChange({ layout }, null)}
      />
      <PictureFields placed={cover} pictures={storybook.pictures} onChange={onChange} />
      {drawable || busy ? (
        <div className="flex flex-col gap-3 border-t pt-4">
          <Field>
            <FieldLabel htmlFor={`${id}-notes`}>A new picture for the cover</FieldLabel>
            <Textarea
              id={`${id}-notes`}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={MAX_COVER_NOTES}
              rows={3}
              placeholder="Pema under the old tree at sunrise"
              aria-describedby={`${id}-notes-help`}
            />
            <FieldDescription id={`${id}-notes-help`}>
              Say what it should show, or leave this empty. It is drawn in the look of your story and joins the pictures above.
            </FieldDescription>
          </Field>
          <Button size="sm" variant="outline" className="self-start" disabled={busy} onClick={() => onDraw(notes)}>
            {busy ? <Spinner data-icon="inline-start" /> : <PaintBrushIcon data-icon="inline-start" />}
            {busy ? "Being drawn" : "Draw a new cover"}
          </Button>
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="flex items-start gap-2 text-xs text-destructive">
          <WarningCircleIcon className="mt-0.5 shrink-0" />
          {problem}
        </p>
      ) : null}
    </div>
  )
}

function DeleteStorybook({ id, onError }: { id: string; onError: (message: string) => void }) {
  const remove = useMutation({
    mutationFn: () => unwrap(deleteStorybookAction(id)),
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
          <AlertDialogTitle>Delete this storybook?</AlertDialogTitle>
          <AlertDialogDescription>The storybook is removed for good. The story it was made from stays as it is.</AlertDialogDescription>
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
