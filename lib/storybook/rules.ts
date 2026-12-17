import { z } from "zod"

import { citedKeys, plainText, scenes, type Format, type ScriptSource } from "../script/rules"

/* What a storybook is, and what may be in one. Safe to import in the
   browser: the editor and the server go by the same rules.

   A storybook is a cover and a row of openings. An opening is two pages
   side by side, as a book lies open: the words on one and the picture on
   the other, unless its layout says otherwise. The book is a copy of the
   story it was made from, words and pictures as they were that day; from
   then on the two are edited apart.

   Every size in a book is a share of its page's width, so an opening looks
   the same as a thumbnail, on a phone, full screen and in the PDF. */

/** A page's width over its height, by the shape the story's frames were drawn in. */
export const PAGE_RATIOS: Record<Format, number> = { "16:9": 4 / 3, "1:1": 1, "9:16": 3 / 4 }

export const FONTS = [
  { key: "lora", label: "Lora", note: "a book's serif" },
  { key: "andika", label: "Andika", note: "made for early readers" },
  { key: "baloo", label: "Baloo", note: "round and playful" },
  { key: "patrick", label: "Patrick Hand", note: "handwritten" },
  { key: "playfair", label: "Playfair", note: "classic, high contrast" },
  { key: "jomolhari", label: "Jomolhari", note: "for Tibetan" },
] as const
export type FontKey = (typeof FONTS)[number]["key"]
const fontKeys = FONTS.map((font) => font.key) as [FontKey, ...FontKey[]]

/** Paper and ink that go together, to choose at once. Any other pair can be mixed. */
export const COLOURS = [
  { label: "Cream", paper: "#fdf8ee", ink: "#2b2320" },
  { label: "White", paper: "#ffffff", ink: "#1a1a1a" },
  { label: "Saffron", paper: "#fbe7c0", ink: "#4a2a0c" },
  { label: "Rose", paper: "#f9e4e1", ink: "#5a1f27" },
  { label: "Sky", paper: "#e2eef6", ink: "#17324a" },
  { label: "Night", paper: "#1d2440", ink: "#f6ecd2" },
] as const

/** The size of the words, as a percentage of the page's width. */
export const SIZES = [
  { key: "small", label: "Small", share: 3.4 },
  { key: "medium", label: "Medium", share: 4.4 },
  { key: "large", label: "Large", share: 5.6 },
  { key: "huge", label: "Huge", share: 7.2 },
] as const
export type SizeKey = (typeof SIZES)[number]["key"]
const sizeKeys = SIZES.map((size) => size.key) as [SizeKey, ...SizeKey[]]
export const shareOf = (size: SizeKey) => SIZES.find(({ key }) => key === size)!.share

export const LAYOUTS = [
  { key: "words-first", label: "Words, then picture" },
  { key: "picture-first", label: "Picture, then words" },
  { key: "words", label: "Words alone" },
  { key: "picture", label: "Picture alone" },
] as const
export type LayoutKey = (typeof LAYOUTS)[number]["key"]
const layoutKeys = LAYOUTS.map((layout) => layout.key) as [LayoutKey, ...LayoutKey[]]

export const COVER_LAYOUTS = [
  { key: "top", label: "Title at the top" },
  { key: "bottom", label: "Title at the bottom" },
  { key: "under", label: "Title under the picture" },
] as const
const coverLayoutKeys = COVER_LAYOUTS.map((layout) => layout.key) as [CoverLayoutKey, ...CoverLayoutKey[]]
export type CoverLayoutKey = (typeof COVER_LAYOUTS)[number]["key"]

export const MAX_OPENINGS = 80
export const MAX_OPENING_TEXT = 2_000
export const MAX_COVER_TEXT = 150
export const MAX_COVER_NOTES = 600

const colour = z.string().regex(/^#[0-9a-f]{6}$/i, "A colour is written #rrggbb.")

const styleSchema = z.object({
  font: z.enum(fontKeys),
  size: z.enum(sizeKeys),
  align: z.enum(["start", "center"]),
  ink: colour,
  paper: colour,
})
export type Style = z.infer<typeof styleSchema>

/** How a picture sits on its page: whole, or filling it, kept around a point (percentages from its top left). */
const placedPicture = {
  pictureId: z.uuid().nullable(),
  fit: z.enum(["whole", "fill"]),
  focusX: z.number().min(0).max(100),
  focusY: z.number().min(0).max(100),
}

const openingSchema = z.object({
  id: z.string().min(1).max(40),
  text: z.string().max(MAX_OPENING_TEXT),
  layout: z.enum(layoutKeys),
  ...placedPicture,
  /** Where this opening departs from the book's style. */
  style: styleSchema.partial(),
})
export type Opening = z.infer<typeof openingSchema>

const coverSchema = z.object({
  title: z.string().max(MAX_COVER_TEXT),
  subtitle: z.string().max(MAX_COVER_TEXT),
  author: z.string().max(MAX_COVER_TEXT),
  layout: z.enum(coverLayoutKeys),
  ...placedPicture,
})
export type Cover = z.infer<typeof coverSchema>

export const bookSchema = z.object({
  /** The shape the story's frames were drawn in, which gives the page its shape. */
  format: z.enum(["16:9", "9:16", "1:1"]),
  /** The language of the words, as a code. Null when not known. */
  language: z.string().max(35).nullable(),
  style: styleSchema,
  cover: coverSchema,
  openings: z.array(openingSchema).min(1).max(MAX_OPENINGS),
})
export type Book = z.infer<typeof bookSchema>

export const DEFAULT_STYLE: Style = { font: "lora", size: "medium", align: "start", ink: "#2b2320", paper: "#fdf8ee" }

/** An opening's style: the book's, with what the opening changes. */
export const styleOf = (book: Style, opening: Opening): Style => ({ ...book, ...opening.style })

const centred = { fit: "whole", focusX: 50, focusY: 50 } as const

export const blankOpening = (id: string): Opening => ({ id, text: "", layout: "words", pictureId: null, ...centred, style: {} })

/** The scenes that have no finished picture yet, or whose picture is being drawn again. A book can be made when there are none. */
export function unpicturedScenes(
  count: number,
  frames: { sceneIndex: number; status: string; picture: { url: string | null } | null }[],
): number[] {
  return Array.from({ length: count }, (_, index) => index + 1).filter((index) => {
    const own = frames.filter((frame) => frame.sceneIndex === index)
    return own.some((frame) => frame.status === "drawing") || !own.some((frame) => frame.status === "drawn" && frame.picture !== null)
  })
}

export type Story = {
  title: string
  body: string
  language: string | null
  format: Format
  author: string
  sources: ScriptSource[]
}

/* The book a story begins as: its title and author on the cover, over the
   first scene's picture; an opening per scene; and, where the story draws
   on passages, an opening at the end that names them. `pictures` has the
   picture of each scene, in order. */
export function bookFrom(story: Story, pictures: string[]): Book {
  const cited = citedKeys(story.body).flatMap((key) => story.sources.find((source) => source.key === key) ?? [])
  const titles = [...new Set(cited.map((source) => source.title.trim()).filter(Boolean))]
  const english = story.language === null || story.language.startsWith("en")
  const credits = [...(english ? ["This story draws on"] : []), ...titles].join("\n").slice(0, MAX_OPENING_TEXT)
  // The title is on the cover: a heading that only repeats it is left off the page.
  const untitled = story.body.replace(/^#{1,6}[ \t]+(.+)$/gm, (line, heading: string) =>
    plainText(heading).toLowerCase() === story.title.trim().toLowerCase() ? "" : line,
  )
  const openings: Opening[] = scenes(untitled).map((scene, index) => ({
    ...blankOpening(`scene-${scene.index}`),
    text: plainText(scene.narration).slice(0, MAX_OPENING_TEXT),
    layout: "words-first",
    pictureId: pictures[index] ?? null,
  }))
  return {
    format: story.format,
    language: story.language,
    style: DEFAULT_STYLE,
    cover: {
      title: story.title.slice(0, MAX_COVER_TEXT),
      subtitle: "",
      author: story.author.slice(0, MAX_COVER_TEXT),
      layout: "bottom",
      pictureId: pictures[0] ?? null,
      fit: "fill",
      focusX: 50,
      focusY: 50,
    },
    openings: [
      ...openings,
      ...(titles.length > 0 ? [{ ...blankOpening("sources"), text: credits, style: { size: "small", align: "center" } } as Opening] : []),
    ].slice(0, MAX_OPENINGS),
  }
}

/** Every picture the book shows, each once. */
export const picturesIn = (book: Book): string[] => [
  ...new Set([book.cover.pictureId, ...book.openings.map((opening) => opening.pictureId)].filter((id): id is string => id !== null)),
]

const channel = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
const luminance = (hex: string) =>
  [0.2126, 0.7152, 0.0722].reduce(
    (sum, weight, index) => sum + weight * channel(parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255),
    0,
  )

/** Whether words in `ink` can be read on `paper`: WCAG's 4.5 to 1. */
export function readable({ ink, paper }: Pick<Style, "ink" | "paper">): boolean {
  const [dark, light] = [luminance(ink), luminance(paper)].sort((a, b) => a - b)
  return (light + 0.05) / (dark + 0.05) >= 4.5
}

/** The state of the cover's picture, where one is being drawn. */
export type CoverDrawing = "none" | "drawing" | "drawn" | "failed"
