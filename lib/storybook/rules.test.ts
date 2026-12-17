import { describe, expect, it } from "vitest"

import {
  blankOpening,
  bookFrom,
  bookSchema,
  CLOSING,
  COLOURS,
  DEFAULT_STYLE,
  MAX_OPENING_TEXT,
  movable,
  pageRatio,
  pictureRatio,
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

  it("names no passages on its last page when none is cited, and has no English there when the story is not in English", () => {
    expect(bookFrom(story({ body: "It waited." }), ids).openings.map(({ id, text }) => [id, text])).toEqual([
      ["scene-1", "It waited."],
      [CLOSING, ""],
    ])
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

describe("a picture in its place", () => {
  const wide = { width: 1376, height: 768 }
  it("is cut at the sides on one page, and not at all across both", () => {
    expect(movable(wide, pictureRatio("16:9", "words-first"))).toEqual({ x: true, y: false })
    expect(movable(wide, pictureRatio("16:9", "picture"))).toEqual({ x: false, y: false })
  })

  it("fits one page whole where the story was drawn square or tall", () => {
    expect(movable({ width: 1024, height: 1024 }, pictureRatio("1:1", "picture-first"))).toEqual({ x: false, y: false })
    expect(movable({ width: 768, height: 1376 }, pictureRatio("9:16", "words-first"))).toEqual({ x: false, y: false })
  })

  it("can be moved both ways when its size is not known", () => {
    expect(movable({ width: null, height: null }, 1)).toEqual({ x: true, y: true })
  })
})

describe("a book", () => {
  it("saved before its cover's words could be placed, or its pictures filled their pages, still opens", () => {
    const book = bookFrom(story(), ids)
    const before = {
      ...book,
      cover: { ...book.cover, places: undefined, shape: undefined, layout: "under", fit: "fill" },
      openings: book.openings.map((one) => ({ ...one, fit: "whole" })),
    }
    expect(bookSchema.parse(before)).toEqual(book)
  })

  it("saved when its cover was as wide as the open book has its words on one page, none over another", () => {
    const book = bookFrom(story({ title: "The Apricot Tree and the Seasons" }), ids)
    const place = (y: number, size: number, width: number) => ({ ...book.cover.places.title, y, size, width })
    const places = { title: place(6.6, 10, 90), subtitle: place(19.1, 5.5, 80), author: place(97, 5, 30) }
    const wide = { ...book, cover: { ...book.cover, subtitle: "A tale of Pema", places, shape: undefined } }
    const now = bookSchema.parse(wide)
    // The title takes two lines now, so what was under one is put under both; nothing else moves.
    expect(now.cover.places.title).toEqual({ ...places.title, width: 94 })
    expect(now.cover.places.subtitle.y).toBeGreaterThan(28)
    expect(now.cover.places.subtitle.y).toBeLessThan(40)
    expect(now.cover.places.author).toEqual({ ...places.author, width: 60 })
    // Once only: from then on they stay where the creator puts them.
    expect(bookSchema.parse(now)).toEqual(now)
    const apart = bookSchema.parse({ ...wide, cover: { ...wide.cover, places: { ...places, subtitle: place(60, 5.5, 80) } } })
    expect(apart.cover.places.subtitle.y).toBe(60)
  })

  it("has a cover of one page", () => {
    expect(movable({ width: 1376, height: 768 }, pageRatio("16:9"))).toEqual({ x: true, y: false })
    expect(pageRatio("16:9")).toBe(pictureRatio("16:9", "words-first"))
  })

  it("names each picture once", () => {
    const book = bookFrom(story(), [ids[0], ids[0]])
    expect(picturesIn(book)).toEqual([ids[0]])
  })

  it("is refused with a colour or a font that is not one, so nothing but a style reaches the page", () => {
    const book = bookFrom(story(), ids)
    expect(bookSchema.safeParse({ ...book, style: { ...book.style, paper: "url(https://example.com)" } }).success).toBe(false)
    expect(bookSchema.safeParse({ ...book, style: { ...book.style, font: "comic" } }).success).toBe(false)
    expect(bookSchema.safeParse({ ...book, openings: [] }).success).toBe(false)
    const { shadow, ...title } = book.cover.places.title
    const before = bookSchema.parse({ ...book, cover: { ...book.cover, places: { ...book.cover.places, title } } })
    expect(before.cover.places.title.shadow).toEqual(shadow)
    const off = { ...book.cover.places, title: { ...book.cover.places.title, x: 140 } }
    expect(bookSchema.safeParse({ ...book, cover: { ...book.cover, places: off } }).success).toBe(false)
  })

  it("gives a page its own look over the book's", () => {
    expect(styleOf(DEFAULT_STYLE, { ...blankOpening("a"), style: { size: "huge" } })).toEqual({ ...DEFAULT_STYLE, size: "huge" })
  })

  it("offers only colours that can be read, and knows those that cannot", () => {
    for (const pair of [...COLOURS, DEFAULT_STYLE]) expect(readable(pair)).toBe(true)
    expect(readable({ ink: "#bbbbbb", paper: "#ffffff" })).toBe(false)
  })
})
