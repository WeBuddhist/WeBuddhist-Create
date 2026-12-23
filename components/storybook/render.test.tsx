import type { ReactNode } from "react"
import { renderToString } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import { MakeStorybook } from "@/components/storybook/make-storybook"
import { StorybookEditor } from "@/components/storybook/storybook-editor"
import { StorybookList } from "@/components/storybook/storybook-list"
import { StorybookReader } from "@/components/storybook/storybook-reader"
import { changed, undone } from "@/components/storybook/use-book-editor"
import { newest } from "@/components/storybook/use-storybook"
import type { FrameView } from "@/lib/frames"
import type { ScriptView } from "@/lib/scripts"
import type { StorybookView } from "@/lib/storybooks"
import { bookFrom, type Book } from "@/lib/storybook/rules"

/* Each of the storybook's screens renders to HTML from plausible data and
   says what it should; and the two rules of the editor that are functions. */

vi.mock("@/app/[locale]/studio/script/storybooks/actions", () => ({
  createStorybookAction: vi.fn(),
  saveStorybookAction: vi.fn(),
  deleteStorybookAction: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("@/components/storybook/fonts", () => ({ bookFonts: "book-fonts", familyOf: (font: string) => `${font}, serif` }))

const ids = ["0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10", "0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a11"]
const picture = (id: string) => ({
  id,
  kind: "image" as const,
  mime: "image/png",
  bytes: 64,
  width: 1376,
  height: 768,
  durationMs: null,
  filename: "scene.png",
  url: `https://pictures.example/${id}.png`,
  altText: null,
})
const body = "[Visual: the fox at dusk]\nThe fox came.\n\n[Visual: a bowl]\nIt waited."
const book = bookFrom({ title: "The fox", body, language: "en", format: "16:9", author: "Tenzin", sources: [] }, ids)
const storybook = (over: Partial<StorybookView> = {}): StorybookView => ({
  id: "b1",
  book,
  revision: 1,
  pictures: ids.map(picture),
  readings: [],
  coverStatus: "none",
  coverError: null,
  scriptId: "s1",
  signedAt: "2026-12-17T10:00:00.000Z",
  ...over,
})
const render = (node: ReactNode) =>
  renderToString(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>).replaceAll("<!-- -->", "")

describe("the editor", () => {
  it("shows every page, the cover chosen, with what can be changed about it", () => {
    const html = render(<StorybookEditor storybook={storybook()} drawing />)
    for (const words of [
      "The fox came.",
      "It waited.",
      "Page 1",
      "Page 2",
      "Powered by WeBuddhist",
      "Drag the words to place them",
      "Draw a new cover",
      "Save as PDF",
      "Saved",
    ])
      expect(html).toContain(words)
    expect(html).toContain('value="Tenzin"')
    expect(html).toContain('href="/studio/script/s1"')
  })

  it("offers no new cover where none can be drawn", () => {
    expect(render(<StorybookEditor storybook={storybook()} drawing={false} />)).not.toContain("Draw a new cover")
    const orphan = render(<StorybookEditor storybook={storybook({ scriptId: null })} drawing />)
    expect(orphan).not.toContain("Draw a new cover")
    expect(orphan).not.toContain("The story it was made from</a>")
  })

  it("says that a cover is being drawn, and why one was not", () => {
    expect(render(<StorybookEditor storybook={storybook({ coverStatus: "drawing" })} drawing />)).toContain("Being drawn")
    expect(
      render(<StorybookEditor storybook={storybook({ coverStatus: "failed", coverError: "The model is busy." })} drawing />),
    ).toContain("The model is busy.")
  })
})

describe("the reader and the list", () => {
  it("open at the cover, which is one page in size, and on a phone as tall as the first page under it", () => {
    const html = render(<StorybookReader storybook={storybook()} />)
    expect(html).toContain(`src="https://pictures.example/${ids[0]}.png"`)
    expect(html).toContain('aria-label="The next page"')
    // The first page is there only as an unseen copy that gives a narrow screen's cover its height.
    const sizer = html.match(/<div aria-hidden="true" inert="" class="invisible sm:hidden">.*?The fox came\./)
    expect(sizer).not.toBeNull()
    expect(html.replace(sizer![0], "")).not.toContain("The fox came.")
    expect(html).toContain("aspect-(--one)")
    expect(html).toContain("max-sm:aspect-auto max-sm:h-full")
  })

  it("offer to read the book aloud where a page has its voice, and say how to record one where none has", () => {
    const silent = render(<StorybookReader storybook={storybook()} />)
    expect(silent).not.toContain("Read to me")
    expect(silent).toContain("This book has no voice yet.")
    const readings = [{ sceneIndex: 1, narration: "The fox came.", url: "https://sounds.example/1.wav" }]
    const spoken = render(<StorybookReader storybook={storybook({ readings })} />)
    expect(spoken).toContain('aria-label="Read to me"')
    expect(spoken).not.toContain("This book has no voice yet.")
  })

  it("list a book by its cover", () => {
    const card = { id: "b1", title: "The fox", book, openings: 2, cover: picture(ids[0]), at: "2026-12-17T10:00:00.000Z" }
    const html = render(<StorybookList storybooks={[card]} />)
    expect(html).toContain('href="/studio/script/storybooks/b1"')
    expect(html).toContain("2 pages")
  })
})

describe("the way to a storybook", () => {
  const frame = (sceneIndex: number, over: Partial<FrameView> = {}): FrameView => ({
    id: `f${sceneIndex}`,
    sceneIndex,
    cue: "",
    prompt: null,
    status: "drawn",
    errorMessage: null,
    picture: picture(ids[0]),
    stale: false,
    createdAt: "2026-12-17T10:00:00.000Z",
    ...over,
  })
  const make = (frames: FrameView[], storybooks: { id: string; title: string }[] = []) =>
    render(<MakeStorybook script={{ id: "s1", body, frames } as ScriptView} storybooks={storybooks} onError={() => {}} />)
  const button = (html: string) => html.match(/<button[^>]*>/)![0]

  it("is shut until every scene has its picture", () => {
    const html = make([frame(1)])
    expect(html).toContain("Still to draw: scene 2.")
    expect(button(html)).toContain('disabled=""')
    expect(button(make([frame(1), frame(2)]))).not.toContain('disabled=""')
  })

  it("warns of pictures drawn for an earlier direction", () => {
    const html = make([frame(1), frame(2, { stale: true })])
    expect(html).toContain("The picture of scene 2 was drawn for an earlier direction")
  })

  it("opens the book once it is made, instead of making another", () => {
    const html = make([frame(1), frame(2, { stale: true })], [{ id: "b1", title: "The fox" }])
    expect(html).toContain("Open storybook")
    expect(html).not.toContain("Turn into a storybook")
    expect(html).not.toContain("earlier direction")
    expect(html).toContain('href="/studio/script/storybooks/b1"')
    expect(html).not.toContain("Storybooks made from this story")
  })
})

describe("the steps back", () => {
  const retitled = (title: string) => (now: Book) => ({ ...now, cover: { ...now.cover, title } })
  it("take typing in one field as one step, and each other change as its own", () => {
    let history = { book, past: [] as Book[], field: null as string | null }
    history = changed(history, retitled("A"), "cover:title")
    history = changed(history, retitled("Ab"), "cover:title")
    history = changed(history, (now) => ({ ...now, openings: now.openings.slice(1) }), null)
    expect(history.past).toHaveLength(2)
    history = undone(history)
    expect(history.book.openings).toHaveLength(book.openings.length)
    expect(history.book.cover.title).toBe("Ab")
    expect(undone(undone(history)).book).toBe(book)
  })
})

describe("the newest of two copies", () => {
  it("has the book of the higher revision and the pictures read last", () => {
    const page = storybook({ signedAt: "2026-12-17T11:00:00.000Z" })
    const held = storybook({ revision: 4, book: { ...book, language: "bo" }, pictures: [] })
    expect(newest(page, held)).toMatchObject({ revision: 4, book: { language: "bo" }, pictures: page.pictures })
    expect(newest(page, undefined)).toBe(page)
  })
})
