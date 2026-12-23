"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import { cn } from "cn"

import {
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  BookOpenIcon,
  PaintBrushIcon,
  PlusIcon,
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
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { unwrap } from "@/components/publish/unwrap"
import type { SaveState } from "@/components/storybook/autosave"
import { Choices } from "@/components/storybook/choices"
import { CoverPlacer } from "@/components/storybook/cover-placer"
import { bookFonts } from "@/components/storybook/fonts"
import { CoverView, OpeningView, type Whole } from "@/components/storybook/opening"
import { PictureFields } from "@/components/storybook/picture-fields"
import { SaveAsPdf } from "@/components/storybook/save-as-pdf"
import { Slide } from "@/components/storybook/slide"
import { Colour, StyleFields } from "@/components/storybook/style-fields"
import { useBookEditor } from "@/components/storybook/use-book-editor"
import { useCoverWait, usePictures, useStorybook } from "@/components/storybook/use-storybook"
import { deleteStorybookAction } from "@/app/studio/script/storybooks/actions"
import type { StorybookView } from "@/lib/storybooks"
import {
  blankOpening,
  BOOK_RATIOS,
  COVER_COLOURS,
  COVER_LINES,
  COVER_SIZE,
  COVER_WIDTH,
  LAYOUTS,
  MAX_COVER_NOTES,
  MAX_COVER_TEXT,
  SHADOW_BLUR,
  MAX_OPENING_TEXT,
  MAX_OPENINGS,
  pageRatio,
  pictureRatio,
  styleOf,
  type Book,
  type Cover,
  type CoverLine,
  type Opening,
  type Place,
} from "@/lib/storybook/rules"

/* The storybook's editor: the chosen page as large as the window lets it
   be, every page in a row under it, and beside them what can be changed:
   this page, or the look of the whole book. The cover's words are put anywhere
   on its picture (cover-placer.tsx); the pages are laid out, not drawn
   freely, so a page cannot be put together wrong. Words stay inside the
   book either way. Nothing needs saving: each
   change is saved by itself (use-book-editor.ts) and can be undone. */

const COVER = "cover"

/* The editor is as wide as makes the page, the row under it and the header
   above fill the window's height: 20rem is all but the page, 19.5rem the
   column beside it and the gap. So its edges are the book's own at any size
   of window, and nothing has to be scrolled to see the page whole. In a
   low window it is the studio's own column, 68rem inside its margins. */
const widest = (ratio: number) => `max(68rem, calc((100svh - 20rem) * ${ratio} + 19.5rem))`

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
  const [line, setLine] = useState<CoverLine>("title")
  const [fit, setFit] = useState(1)
  const [error, setError] = useState<string | null>(null)

  // A page that is gone, as after undoing the adding of it, leaves the cover chosen.
  const at = book.openings.findIndex((opening) => opening.id === chosen)
  const opening = book.openings[at] ?? null

  const changeCover = (cover: Partial<Cover>, field: string | null) =>
    change((now) => ({ ...now, cover: { ...now.cover, ...cover } }), field && `cover:${field}`)
  const placeLine = (line: CoverLine, point: Pick<Place, "x" | "y">, field: string | null) =>
    change((now) => {
      const { places } = now.cover
      return { ...now, cover: { ...now.cover, places: { ...places, [line]: { ...places[line], ...point } } } }
    }, field)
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
    <div className={cn("mx-auto flex w-full flex-col gap-4", bookFonts)} style={{ maxWidth: widest(BOOK_RATIOS[format]) }}>
      <header className="flex flex-col gap-2">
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

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-4 lg:self-start">
          <section aria-label="The page" className="flex flex-col gap-3">
            {/* The line around it is the paper's edge: white paper on a white screen has none. The cover is
                one page, so half as wide as the openings and as high: nothing moves between them. */}
            <div className={cn("outline-1 outline-border", !opening && "mx-auto w-full sm:w-1/2")}>
              {opening ? (
                <OpeningView whole={whole} opening={opening} picture={pictureOf(opening.pictureId)} onFit={setFit} />
              ) : (
                <CoverPlacer
                  whole={whole}
                  cover={book.cover}
                  picture={pictureOf(book.cover.pictureId)}
                  chosen={line}
                  onChoose={setLine}
                  onPlace={placeLine}
                  onFit={setFit}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {/* Said in this row, which is there either way, so typing one word too many does not push the pages down. */}
              <p className="me-auto text-sm text-pretty text-muted-foreground tabular-nums">
                {opening ? `Page ${at + 1} of ${book.openings.length}` : "Cover"}
                {fit < 0.995 && opening?.layout !== "picture"
                  ? ` · The ${opening ? "words are" : "title is"} made smaller, to fit`
                  : opening
                    ? null
                    : " · Drag the words to place them"}
              </p>
              {opening ? (
                <>
                  <Button size="sm" variant="ghost" disabled={at === 0} onClick={() => move(-1)}>
                    <ArrowLeftIcon data-icon="inline-start" />
                    Move earlier
                  </Button>
                  <Button size="sm" variant="ghost" disabled={at === book.openings.length - 1} onClick={() => move(1)}>
                    Move later
                    <ArrowRightIcon data-icon="inline-end" />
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
          </section>
          <Thumbnails book={book} whole={whole} chosen={opening?.id ?? COVER} pictureOf={pictureOf} onChoose={setChosen} />
        </div>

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
                format={book.format}
                line={line}
                onChoose={setLine}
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
const THUMB_WIDTH = 104

/* The whole book in a row under the page, the chosen one kept in sight. */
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
  const row = useRef<HTMLOListElement>(null)
  const place = book.openings.findIndex((opening) => opening.id === chosen)
  useEffect(() => {
    const list = row.current
    const item = list?.children[place + 1]
    if (!list || !item) return
    // Only the row is moved, never the page, and by enough to show there is more beside it.
    const [seen, own] = [list.getBoundingClientRect(), item.getBoundingClientRect()]
    const peek = own.width / 2
    if (own.left < seen.left + peek) list.scrollLeft -= seen.left + peek - own.left
    else if (own.right > seen.right - peek) list.scrollLeft += own.right - seen.right + peek
  }, [place])

  const height = Math.round(THUMB_WIDTH / BOOK_RATIOS[book.format])
  return (
    <nav aria-label="Pages of the storybook" className="min-w-0">
      <ol ref={row} className="flex scroll-fade-x gap-3 overflow-x-auto overscroll-x-contain p-1">
        <Thumbnail label="Cover" current={chosen === COVER} pages={1} height={height} onChoose={() => onChoose(COVER)}>
          <CoverView whole={whole} cover={book.cover} picture={pictureOf(book.cover.pictureId)} />
        </Thumbnail>
        {book.openings.map((opening, index) => (
          <Thumbnail
            key={opening.id}
            label={`Page ${index + 1}`}
            current={chosen === opening.id}
            pages={2}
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
  pages,
  height,
  onChoose,
  children,
}: {
  label: string
  current: boolean
  /** How many pages wide it is. */
  pages: 1 | 2
  height: number
  onChoose: () => void
  children: React.ReactNode
}) {
  return (
    <li className="shrink-0">
      <button
        type="button"
        aria-current={current ? "page" : undefined}
        onClick={onChoose}
        className="group flex cursor-pointer flex-col items-center gap-1 text-xs text-muted-foreground tabular-nums outline-none aria-[current=page]:text-foreground"
      >
        <span
          aria-hidden
          className="block overflow-hidden opacity-45 outline-1 outline-border transition-opacity duration-150 ease-out group-hover:opacity-100 group-hover:outline-foreground/40 group-focus-visible:opacity-100 group-aria-[current=page]:opacity-100 motion-reduce:transition-none group-focus-visible:outline-2 group-focus-visible:outline-ring group-aria-[current=page]:outline-2 group-aria-[current=page]:outline-primary"
          style={{ width: (THUMB_WIDTH * pages) / 2, height }}
        >
          <span
            className="block origin-top-left"
            style={{ width: (DRAWN_WIDTH * pages) / 2, transform: `scale(${THUMB_WIDTH / DRAWN_WIDTH})` }}
          >
            {children}
          </span>
        </span>
        {label}
      </button>
    </li>
  )
}

/* ---------- what can be changed ---------- */

/** The panel's groups, one under another with a rule between. */
const SECTIONS = "flex flex-col divide-y *:py-5 *:first:pt-0 *:last:pb-0"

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
    <div className={SECTIONS}>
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
        <PictureFields
          placed={opening}
          pictures={storybook.pictures}
          ratio={pictureRatio(book.format, opening.layout)}
          onChange={(change, field) => onChange(opening.id, change, field)}
        />
      )}
      {opening.layout === "picture" ? null : (
        <details>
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

function CoverFields({
  cover,
  format,
  line,
  onChoose,
  storybook,
  onChange,
  drawable,
  busy,
  problem,
  onDraw,
}: {
  cover: Cover
  format: Book["format"]
  line: CoverLine
  onChoose: (line: CoverLine) => void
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
    <div className={SECTIONS}>
      <div className="flex flex-col gap-4">
        {COVER_LINES.map(({ key, label }) => (
          <Field key={key}>
            <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
            <Input
              id={`${id}-${key}`}
              value={cover[key]}
              onChange={(event) => onChange({ [key]: event.target.value }, key)}
              onFocus={() => onChoose(key)}
              maxLength={MAX_COVER_TEXT}
              dir="auto"
            />
          </Field>
        ))}
      </div>
      <LineFields cover={cover} line={line} onChoose={onChoose} onChange={onChange} />
      <PictureFields placed={cover} pictures={storybook.pictures} ratio={pageRatio(format)} onChange={onChange} />
      {drawable || busy ? (
        <div className="flex flex-col gap-3">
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

/** How one of the cover's lines looks: the one last touched, on the cover or in its field. */
function LineFields({
  cover,
  line,
  onChoose,
  onChange,
}: {
  cover: Cover
  line: CoverLine
  onChoose: (line: CoverLine) => void
  onChange: (change: Partial<Cover>, field: string | null) => void
}) {
  const id = useId()
  const place = cover.places[line]
  const set = (change: Partial<Place>, field: string | null) =>
    onChange({ places: { ...cover.places, [line]: { ...place, ...change } } }, field && `${field}:${line}`)
  return (
    <div className="flex flex-col gap-4">
      <Choices
        legend="Change the look of"
        options={[
          { value: "title", label: "Title" },
          { value: "subtitle", label: "Line" },
          { value: "author", label: "Author" },
        ]}
        value={line}
        onChange={onChoose}
      />
      <Slide id={`${id}-size`} label="Size" {...COVER_SIZE} step={0.5} value={place.size} onChange={(size) => set({ size }, "size")} />
      <Slide id={`${id}-width`} label="Width" {...COVER_WIDTH} value={place.width} onChange={(width) => set({ width }, "width")} />
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-xs font-medium">Colour</legend>
        <div className="flex flex-wrap gap-2">
          {COVER_COLOURS.map(({ label, ink }) => (
            <button
              key={ink}
              type="button"
              aria-pressed={place.ink === ink}
              aria-label={label}
              title={label}
              onClick={() => set({ ink }, null)}
              className="size-7 rounded-md border outline-offset-2 outline-primary focus-visible:outline-2 aria-pressed:outline-2"
              style={{ backgroundColor: ink }}
            />
          ))}
        </div>
        <Colour id={`${id}-ink`} label="Another colour" value={place.ink} onChange={(ink) => set({ ink }, "ink")} />
      </fieldset>
      <fieldset className="flex min-w-0 flex-col gap-4">
        <legend className="mb-2 text-xs font-medium">Shadow</legend>
        <Slide
          id={`${id}-strength`}
          label="Strength"
          value={place.shadow.strength}
          onChange={(strength) => set({ shadow: { ...place.shadow, strength } }, "strength")}
        />
        <Slide
          id={`${id}-blur`}
          label="Blur"
          {...SHADOW_BLUR}
          value={place.shadow.blur}
          disabled={place.shadow.strength === 0}
          onChange={(blur) => set({ shadow: { ...place.shadow, blur } }, "blur")}
        />
      </fieldset>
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
