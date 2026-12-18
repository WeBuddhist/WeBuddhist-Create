import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import { StoryDesk } from "@/components/studio/story-desk"
import type { ScriptCard } from "@/lib/scripts"
import type { StorybookCard } from "@/lib/storybooks"
import { bookFrom } from "@/lib/storybook/rules"

/* The story desk on the studio's home, rendered to HTML from plausible
   data. It does not click anything. */

vi.mock("@/components/storybook/fonts", () => ({ bookFonts: "book-fonts", familyOf: (font: string) => `${font}, serif` }))

const script = (over: Partial<ScriptCard>): ScriptCard => ({
  id: "s1",
  title: "The fox who waited",
  excerpt: "The fox came.",
  tags: [],
  language: "en",
  durationSeconds: 60,
  status: "ready",
  shared: false,
  authorName: "Tenzin",
  at: "2026-12-17T10:00:00.000Z",
  ...over,
})

const book = bookFrom(
  { title: "The fox", body: "[Visual: the fox]\nThe fox came.", language: "en", format: "16:9", author: "Tenzin", sources: [] },
  ["0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10"],
)
const storybook: StorybookCard = {
  id: "b1",
  title: "The fox",
  book: { cover: book.cover, style: book.style, format: book.format, language: book.language },
  openings: 1,
  cover: null,
  at: "2026-12-17T10:00:00.000Z",
}

describe("with nothing written", () => {
  const html = renderToStaticMarkup(<StoryDesk scripts={[]} storybooks={[]} directory={[]} />)

  it("says so, and leads to writing a story and to the scripts a book is made from", () => {
    expect(html).toContain("No scripts yet")
    expect(html).toContain('href="/studio/script"')
    expect(html).toContain("No storybooks yet")
    expect(html).toContain('href="/studio/script/scripts"')
  })

  it("keeps the directory panel off the page", () => {
    expect(html).not.toContain("From the directory")
  })
})

describe("with stories in hand", () => {
  const html = renderToStaticMarkup(
    <StoryDesk
      scripts={[script({}), script({ id: "s2", status: "failed" })]}
      storybooks={[storybook]}
      directory={[script({ id: "s3", title: "A bowl of rice", authorName: "Pema", shared: true })]}
    />,
  )

  it("opens each script and storybook from its row", () => {
    expect(html).toContain('href="/studio/script/s1"')
    expect(html).toContain("The fox who waited")
    expect(html).toContain("Not written")
    expect(html).toContain('href="/studio/script/storybooks/b1"')
  })

  it("shows what others shared, by name", () => {
    expect(html).toContain('href="/studio/script/directory"')
    expect(html).toContain('href="/studio/script/s3"')
    expect(html).toContain("By Pema")
  })
})
