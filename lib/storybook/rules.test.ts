import { describe, expect, it } from "vitest"

import {
  blankOpening,
  bookFrom,
  bookSchema,
  COLOURS,
  DEFAULT_STYLE,
  MAX_OPENING_TEXT,
  picturesIn,
  readable,
  styleOf,
  unpicturedScenes,
  type Story,
} from "./rules"

const ids = ["0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10", "0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a11"]
const story = (over: Partial<Story> = {}): Story => ({
  title: "The fox who waited",
  body: [
    "# The fox who waited",
    "[Visual: the fox at dusk]\n[Audio: crickets]\nThe fox came as the **light** went. [[p1]]",
    "[Visual: a bowl]\nIt waited, and was fed.",
  ].join("\n\n"),
  language: "en",
  format: "16:9",
  author: "Tenzin",
  sources: [
    { key: "p1", title: "The Dhammapada", reference: "1", text: "…", textId: "t", editionId: "e", segmentIds: [] },
    { key: "p2", title: "Never cited", reference: null, text: "…", textId: "t", editionId: "e", segmentIds: [] },
  ],
  ...over,
})

describe("the book a story begins as", () => {
  it("has the title on the cover, a page per scene with its words and picture, and the passages it cites at the end", () => {
    const book = bookFrom(story(), ids)
    expect(bookSchema.parse(book)).toEqual(book)
    expect(book.cover).toMatchObject({ title: "The fox who waited", author: "Tenzin", pictureId: ids[0] })
    expect(book.openings.map(({ text, pictureId, layout }) => [text, pictureId, layout])).toEqual([
      ["The fox came as the light went.", ids[0], "words-first"],
      ["It waited, and was fed.", ids[1], "words-first"],
      ["This story draws on\nThe Dhammapada", null, "words"],
    ])
  })

  it("has no page of passages when none is cited, and no English on it when the story is not in English", () => {
    expect(bookFrom(story({ body: "It waited." }), ids).openings).toHaveLength(1)
    const tibetan = bookFrom(story({ language: "bo" }), ids)
    expect(tibetan.openings[2].text).toBe("The Dhammapada")
  })

  it("keeps within what a page may hold", () => {
    const book = bookFrom(story({ body: "word ".repeat(1_000) }), ids)
    expect(book.openings[0].text.length).toBeLessThanOrEqual(MAX_OPENING_TEXT)
    expect(bookSchema.safeParse(book).success).toBe(true)
  })
})

describe("the scenes still without a picture", () => {
  const picture = { url: "https://example.com/a.png" }
  it("are those with no drawn frame, and those being drawn again", () => {
    const frames = [
      { sceneIndex: 1, status: "drawn", picture },
      { sceneIndex: 2, status: "failed", picture: null },
      { sceneIndex: 3, status: "drawing", picture: null },
      { sceneIndex: 3, status: "drawn", picture },
      { sceneIndex: 5, status: "drawn", picture: null },
      // A failure beside a finished picture takes nothing away.
      { sceneIndex: 6, status: "failed", picture: null },
      { sceneIndex: 6, status: "drawn", picture },
    ]
    expect(unpicturedScenes(6, frames)).toEqual([2, 3, 4, 5])
    expect(unpicturedScenes(1, frames)).toEqual([])
  })
})

describe("a book", () => {
  it("names each picture once", () => {
    const book = bookFrom(story(), [ids[0], ids[0]])
    expect(picturesIn(book)).toEqual([ids[0]])
  })

  it("is refused with a colour or a font that is not one, so nothing but a style reaches the page", () => {
    const book = bookFrom(story(), ids)
    expect(bookSchema.safeParse({ ...book, style: { ...book.style, paper: "url(https://example.com)" } }).success).toBe(false)
    expect(bookSchema.safeParse({ ...book, style: { ...book.style, font: "comic" } }).success).toBe(false)
    expect(bookSchema.safeParse({ ...book, openings: [] }).success).toBe(false)
  })

  it("gives a page its own look over the book's", () => {
    expect(styleOf(DEFAULT_STYLE, { ...blankOpening("a"), style: { size: "huge" } })).toEqual({ ...DEFAULT_STYLE, size: "huge" })
  })

  it("offers only colours that can be read, and knows those that cannot", () => {
    for (const pair of [...COLOURS, DEFAULT_STYLE]) expect(readable(pair)).toBe(true)
    expect(readable({ ink: "#bbbbbb", paper: "#ffffff" })).toBe(false)
  })
})
