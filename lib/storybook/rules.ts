import { z } from "zod"

import { citedKeys, plainText, scenes, type Format, type ScriptSource } from "../script/rules"

/* What a storybook is, and what may be in one. Safe to import in the
   browser: the editor and the server go by the same rules.

   A storybook is a cover and a row of openings. An opening is two pages
   side by side, as a book lies open: the words on one and the picture on
   the other, unless its layout says otherwise. The book is a copy of the
   story it was made from, words and pictures as they were that day; from
   then on the two are edited apart.

   The cover is one page in size, as a book's is: opened, it lies beside the
   first page it was over. A picture always fills the part of the book it is
   on: where the two differ in shape its edges are cut, around a point the
   creator can move.

   Every size in a book is a share of its page's width, so an opening looks
   the same as a thumbnail, on a phone, full screen and in the PDF. */

/* The open book's width over its height, by the shape the story's frames
   were drawn in. A wide frame fills both pages, and half of it one page; a
   square or a tall one fits a single page whole. */
export const BOOK_RATIOS: Record<Format, number> = { "16:9": 16 / 9, "1:1": 2, "9:16": 9 / 8 }

/** One page's width over its height, and so the cover's. */
export const pageRatio = (format: Format) => BOOK_RATIOS[format] / 2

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
  { key: "small", label: "Small", share: 3.8 },
  { key: "medium", label: "Medium", share: 5 },
  { key: "large", label: "Large", share: 6.4 },
  { key: "huge", label: "Huge", share: 8 },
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

/** The words that can be on a cover, each placed by itself. */
export const COVER_LINES = [
  { key: "title", label: "Title", name: "title" },
  { key: "subtitle", label: "Line under the title", name: "line under the title" },
  { key: "author", label: "Author", name: "author" },
] as const
export type CoverLine = (typeof COVER_LINES)[number]["key"]

/** Colours for words on a picture. Any other can be mixed. */
export const COVER_COLOURS = [
  { label: "White", ink: "#ffffff" },
  { label: "Ink", ink: "#2b2320" },
  { label: "Butter", ink: "#ffe9a8" },
  { label: "Saffron", ink: "#f2a81d" },
  { label: "Maroon", ink: "#7a1f2b" },
  { label: "Leaf", ink: "#2c5e3f" },
  { label: "Night", ink: "#1d2f5c" },
] as const

export const COVER_SIZE = { min: 3, max: 24 } as const
export const COVER_WIDTH = { min: 20, max: 100 } as const
/** How far a shadow spreads, as a percentage of the size of the letters. Less than the least, and it is all hidden behind them. */
export const SHADOW_BLUR = { min: 5, max: 100 } as const
export const DEFAULT_SHADOW = { strength: 50, blur: 45 } as const

/** The width over the height of the part of the book a picture fills: one page, or both. */
export function pictureRatio(format: Format, layout: LayoutKey): number {
  return layout === "words-first" || layout === "picture-first" ? pageRatio(format) : BOOK_RATIOS[format]
}

/** Which way a picture can be moved in a place of this shape: along the edges that are cut. Both, where its size is not known. */
export function movable(picture: { width: number | null; height: number | null }, ratio: number): { x: boolean; y: boolean } {
  if (!picture.width || !picture.height) return { x: true, y: true }
  const wider = picture.width / picture.height / ratio
  // A picture drawn at 16:9 is a pixel or two off it: too little to move.
  return { x: wider > 1.02, y: wider < 0.98 }
}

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

/** The picture on a page, and the point it is kept around where its edges are cut (percentages from its top left). */
const placedPicture = {
  pictureId: z.uuid().nullable(),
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

/* Where words stand on the cover and how they look there. `x` and `y` are
   shares of the room left over, as a background's position is in CSS: 0 is
   against the left or the top edge, 50 the middle, 100 against the other
   edge. So words are inside the cover wherever they are put, however long
   they get. `size` and `width` are percentages of the cover's width, which
   is a page's: how large the letters are, and how much of it the words may
   take before they go on to a new line. */
const placeSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  size: z.number().min(COVER_SIZE.min).max(COVER_SIZE.max),
  width: z.number().min(COVER_WIDTH.min).max(COVER_WIDTH.max),
  ink: colour,
  /** The shadow around the words; a strength of 0 is none. A book from before it could be changed has the one all had. */
  shadow: z
    .object({
      strength: z.number().min(0).max(100),
      blur: z.number().min(SHADOW_BLUR.min).max(SHADOW_BLUR.max),
    })
    .default(DEFAULT_SHADOW),
})
export type Place = z.infer<typeof placeSchema>

const DEFAULT_PLACES: Record<CoverLine, Place> = {
  title: { x: 50, y: 4, size: 10, width: 90, ink: "#2b2320", shadow: DEFAULT_SHADOW },
  subtitle: { x: 50, y: 34, size: 5.5, width: 80, ink: "#2b2320", shadow: DEFAULT_SHADOW },
  author: { x: 50, y: 97, size: 5, width: 80, ink: "#2b2320", shadow: DEFAULT_SHADOW },
}

const coverSchema = z.object({
  title: z.string().max(MAX_COVER_TEXT),
  subtitle: z.string().max(MAX_COVER_TEXT),
  author: z.string().max(MAX_COVER_TEXT),
  // A book from before its words could be placed has none: they go where a new book's do.
  places: z.object({ title: placeSchema, subtitle: placeSchema, author: placeSchema }).optional(),
  /** Says that the words were placed on a cover of one page. Without it, they were on one as wide as the open book. */
  shape: z.literal("page").optional(),
  ...placedPicture,
})
export type Cover = Omit<z.infer<typeof coverSchema>, "places" | "shape"> & { places: Record<CoverLine, Place>; shape: "page" }

/* Words placed on a cover twice as wide, on one of a page: they keep their
   size, so a line may take up to twice the share of the width it did, and a
   long title goes on to more lines. Where it would then run into the line
   under it, that is put below. How long a title is can only be judged here,
   by the letters in it; a creator who sees it differently drags it. */
function onOnePage(cover: z.infer<typeof coverSchema>, places: Record<CoverLine, Place>, format: Format): Record<CoverLine, Place> {
  const wider = (place: Place): Place => ({ ...place, width: Math.min(94, place.width * 2) })
  const { title, subtitle, author } = { title: wider(places.title), subtitle: wider(places.subtitle), author: wider(places.author) }
  if (!cover.title.trim() || !cover.subtitle.trim()) return { title, subtitle, author }
  // In widths of the page, with the space CoverView leaves around words.
  const space = 0.05
  const high = 1 / pageRatio(format)
  const box = (words: string, { size, width, y }: Place, leading: number) => {
    const lines = Math.ceil((words.trim().length * 0.55 * size) / (width - space * 100))
    const height = Math.min(high, (lines * leading * size) / 100 + space)
    return { top: (y / 100) * (high - height), height }
  }
  const [over, under] = [box(cover.title, title, 1.1), box(cover.subtitle, subtitle, 1.3)]
  const below = over.top + over.height
  if (under.top >= below || under.top + under.height <= over.top) return { title, subtitle, author }
  const y = Math.min(100, Math.round((below / Math.max(0.01, high - under.height)) * 1000) / 10)
  return { title, subtitle: { ...subtitle, y }, author }
}

export const bookSchema = z
  .object({
    /** The shape the story's frames were drawn in, which gives the book its shape. */
    format: z.enum(["16:9", "9:16", "1:1"]),
    /** The language of the words, as a code. Null when not known. */
    language: z.string().max(35).nullable(),
    style: styleSchema,
    cover: coverSchema,
    openings: z.array(openingSchema).min(1).max(MAX_OPENINGS),
  })
  .transform(({ cover, ...book }) => {
    const { places, shape } = cover
    const placed = !places ? DEFAULT_PLACES : shape ? places : onOnePage(cover, places, book.format)
    return { ...book, cover: { ...cover, places: placed, shape: "page" } satisfies Cover as Cover }
  })
export type Book = z.infer<typeof bookSchema>

export const DEFAULT_STYLE: Style = { font: "lora", size: "medium", align: "start", ink: "#2b2320", paper: "#fdf8ee" }

/** An opening's style: the book's, with what the opening changes. */
export const styleOf = (book: Style, opening: Opening): Style => ({ ...book, ...opening.style })

const centred = { focusX: 50, focusY: 50 } as const

/** The id of the page a book ends with: the passages its story draws on, where it names any, and whose studio made it. */
export const CLOSING = "sources"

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
   first scene's picture; an opening per scene; and a closing one that names
   the passages the story draws on, if any. `pictures` has the picture of
   each scene, in order. */
export function bookFrom(story: Story, pictures: string[]): Book {
  const cited = citedKeys(story.body).flatMap((key) => story.sources.find((source) => source.key === key) ?? [])
  const titles = [...new Set(cited.map((source) => source.title.trim()).filter(Boolean))]
  const english = story.language === null || story.language.startsWith("en")
  const credits = titles.length === 0 ? "" : [...(english ? ["This story draws on"] : []), ...titles].join("\n").slice(0, MAX_OPENING_TEXT)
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
      places: DEFAULT_PLACES,
      shape: "page",
      pictureId: pictures[0] ?? null,
      ...centred,
    },
    openings: [
      ...openings.slice(0, MAX_OPENINGS - 1),
      { ...blankOpening(CLOSING), text: credits, style: { size: "small", align: "center" } },
    ],
  }
}

/** Every picture the book shows, each once. */
export const picturesIn = (book: Book): string[] => [
  ...new Set([book.cover.pictureId, ...book.openings.map((opening) => opening.pictureId)].filter((id): id is string => id !== null)),
]

/* The clip that reads a page aloud: the newest that says the page's words,
   whichever scene it was recorded for, so pages can be moved about. A page
   whose words were changed in the book has none, rather than a voice that
   says something else. The first scene's clip also reads the story's
   heading, which is left off its page (bookFrom). */
export function readingFor<R extends { sceneIndex: number; narration: string }>(
  opening: Pick<Opening, "id" | "text">,
  readings: R[],
): R | null {
  const words = opening.text.replace(/\s+/g, " ").trim()
  if (!words) return null
  return (
    readings.find(({ narration }) => narration === words) ??
    readings.find(({ sceneIndex, narration }) => opening.id === `scene-${sceneIndex}` && narration.endsWith(` ${words}`)) ??
    null
  )
}

const channel = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
const luminance = (hex: string) =>
  [0.2126, 0.7152, 0.0722].reduce(
    (sum, weight, index) => sum + weight * channel(parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255),
    0,
  )

/** Whether a colour is nearer to white than to black. */
export const isLight = (hex: string) => luminance(hex) > 0.35

/** Whether words in `ink` can be read on `paper`: WCAG's 4.5 to 1. */
export function readable({ ink, paper }: Pick<Style, "ink" | "paper">): boolean {
  const [dark, light] = [luminance(ink), luminance(paper)].sort((a, b) => a - b)
  return (light + 0.05) / (dark + 0.05) >= 4.5
}

/** The state of the cover's picture, where one is being drawn. */
export type CoverDrawing = "none" | "drawing" | "drawn" | "failed"
