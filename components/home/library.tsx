import type { ReactNode } from "react"
import { Caveat } from "next/font/google"
import { useTranslations } from "next-intl"

import {
  ArrowUpIcon,
  BalloonIcon,
  BookOpenIcon,
  CalendarBlankIcon,
  CheckCircleIcon,
  CompassIcon,
  CopyIcon,
  DotsThreeIcon,
  FilmStripIcon,
  QuotesIcon,
  XIcon,
  type Icon,
} from "@/components/icons"
import { DURATIONS, wordsFor } from "@/lib/script/rules"
import { cn } from "@/lib/utils"

/* The story, then the library under it: how a story is asked for and
   written, and why what it quotes can be trusted. Each row is a heading
   with a line beside it, then three tinted cells, each a name, a sentence
   and a picture.

   The first row's pictures are one large shape in the brand's red, fading
   as it falls off the cell's edge (an arc, a stack of panes, a dial), with
   one crisp piece of the studio laid over it. The second row's borrow the
   vocabulary of a design tool (a comment pin, a reviewer's handwriting, a
   pasted page) and point it at a verse instead of a button. They are
   drawings only, hidden from assistive technology: the name and the
   sentence say it all.

   The words are in the page's language (home.library), the pictures'
   too, with one exception: what is quoted from a text, and the name of
   the text it is quoted from, stay as the library gives them. */

// The reviewer's pen in the source check picture, and nothing else. Not
// preloaded: it is far below the first screen. It writes Latin letters
// only: a note in another script falls through to the page's own face for
// that script (--font-scripts, app/globals.css).
const pen = Caveat({ subsets: ["latin"], weight: "600", preload: false })
const penStyle = { ...pen.style, fontFamily: `${pen.style.fontFamily}, var(--font-scripts)` }

/* The big shapes fade from the brand's red at the top to nothing at the
   foot, where they leave the cell. The stops take the colour from the
   svg's `text-primary`, so the one drawing serves both appearances. */
function Fade({ id, from = 0.85 }: { id: string; from?: number }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="currentColor" stopOpacity={from} />
      <stop offset="1" stopColor="currentColor" stopOpacity="0" />
    </linearGradient>
  )
}

/** A picture that stands on the cell's floor: as wide as the cell up to a
    fixed width, so what is laid over the shape keeps its place on it. */
function Bleed({ children }: { children: ReactNode }) {
  return <div className="absolute bottom-0 left-1/2 w-full max-w-90 -translate-x-1/2">{children}</div>
}

/** The length the request's slider is set to, in seconds. */
const ASKED_FOR = 120

/* The arc: a request rises through it, the way a story rises from a
   sentence. The request is the one the Write page suggests for a child,
   and under it the length the slider is set to. */
function AskPicture() {
  const t = useTranslations("home.library.pictures.ask")
  return (
    <Bleed>
      <svg viewBox="0 0 360 300" className="h-auto w-full text-primary">
        <defs>
          <Fade id="ask-arc" />
        </defs>
        <path d="M0 300A180 180 0 0 1 360 300" fill="none" stroke="url(#ask-arc)" strokeWidth="60" />
      </svg>
      <div className="absolute inset-x-4 top-[36%] flex justify-center text-xs">
        <span className="flex w-full max-w-80 flex-col gap-3 rounded-md border bg-stage-card p-3">
          <span className="text-sm leading-normal">{t("request")}</span>
          <span className="flex items-center justify-between gap-3">
            <span className="flex h-7 min-w-0 items-center gap-2 rounded-md border px-2.5 text-muted-foreground">
              <span className="flex shrink-0 items-center gap-0.5">
                {DURATIONS.map((seconds) => (
                  <span key={seconds} className={cn("size-1 rounded-full", seconds <= ASKED_FOR ? "bg-primary" : "bg-border")} />
                ))}
              </span>
              <span className="truncate tabular-nums">{t("length", { minutes: ASKED_FOR / 60, words: wordsFor(ASKED_FOR) })}</span>
            </span>
            <span className="flex size-7 shrink-0 items-center justify-center bg-primary text-primary-foreground">
              <ArrowUpIcon className="size-3.5" />
            </span>
          </span>
        </span>
      </div>
    </Bleed>
  )
}

/* The panes: the scenes still to come stand behind the one in front,
   each a step back and a step up, as pages of a storyboard are fanned.
   The one in front is written out: when it begins, what is on screen,
   and the words said over it. */
function ScenesPicture() {
  const t = useTranslations("home.library.pictures.scenes")
  return (
    <Bleed>
      <svg viewBox="0 0 360 300" className="h-auto w-full text-primary">
        <defs>
          <Fade id="scenes-pane" />
        </defs>
        <g fill="url(#scenes-pane)">
          <path d="M230 46 340 2v298H230z" opacity="0.35" />
          <path d="M170 62 280 18v282H170z" opacity="0.6" />
          <path d="M110 80 220 36v264H110z" />
        </g>
      </svg>
      <div className="absolute bottom-6 left-4 flex w-[calc(100%-2rem)] max-w-64 flex-col rounded-lg border bg-stage-card text-xs">
        <div className="flex h-9 items-center gap-2 border-b px-3">
          <FilmStripIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="font-medium">{t("position", { current: 2, total: 7 })}</span>
          <span className="ml-auto text-muted-foreground tabular-nums">0:12</span>
        </div>
        <div className="flex flex-col gap-2 p-3">
          <p className="leading-normal text-muted-foreground">{t("visual")}</p>
          <p className="text-sm leading-normal">{t("narration")}</p>
        </div>
      </div>
    </Bleed>
  )
}

/** The formats a story can start from, around the dial, and the one it
    is turned to. `id` is the format's name in the messages
    (home.library.pictures.formats). */
const formats: { icon: Icon; id: "verseExplainer" | "childrensStory" | "guidedMeditation" | "holyDay" }[] = [
  { icon: QuotesIcon, id: "verseExplainer" },
  { icon: BalloonIcon, id: "childrensStory" },
  { icon: CompassIcon, id: "guidedMeditation" },
  { icon: CalendarBlankIcon, id: "holyDay" },
]

/** A point on a circle at `angle` degrees, counted from the right and
    rising, in svg's downward coordinates. */
const at = (cx: number, cy: number, r: number, angle: number) => {
  const radians = (angle * Math.PI) / 180
  return [cx + r * Math.cos(radians), cy - r * Math.sin(radians)] as const
}

/** One segment of a ring, from `a0` round to the smaller `a1`. */
function wedge(cx: number, cy: number, outer: number, inner: number, a0: number, a1: number) {
  const [ox0, oy0] = at(cx, cy, outer, a0)
  const [ox1, oy1] = at(cx, cy, outer, a1)
  const [ix0, iy0] = at(cx, cy, inner, a0)
  const [ix1, iy1] = at(cx, cy, inner, a1)
  return `M${ox0} ${oy0}A${outer} ${outer} 0 0 1 ${ox1} ${oy1}L${ix1} ${iy1}A${inner} ${inner} 0 0 0 ${ix0} ${iy0}Z`
}

const DIAL = { cx: 180, cy: 236, outer: 176, inner: 106 }
const TURNED_TO = 1

/* The dial: a quarter of it to each format, and the one it is turned to
   lit in the brand's red, with its name held up beside it. */
function SkillPicture() {
  const t = useTranslations("home.library.pictures.formats")
  const { cx, cy, outer, inner } = DIAL
  const span = 180 / formats.length
  const mid = (outer + inner) / 2
  const [nameX, nameY] = at(cx, cy, outer + 14, 180 - span * (TURNED_TO + 0.5))
  return (
    <Bleed>
      <svg viewBox="0 0 360 240" className="h-auto w-full text-primary">
        <defs>
          <Fade id="skill-dial" />
        </defs>
        {formats.map((format, index) => {
          const a0 = 180 - span * index - 1.5
          const a1 = 180 - span * (index + 1) + 1.5
          const [x, y] = at(cx, cy, mid, (a0 + a1) / 2)
          const on = index === TURNED_TO
          return (
            <g key={format.id}>
              <path
                d={wedge(cx, cy, outer, inner, a0, a1)}
                fill={on ? "url(#skill-dial)" : "currentColor"}
                className={on ? undefined : "text-foreground/8"}
              />
              <format.icon
                x={x - 11}
                y={y - 11}
                width={22}
                height={22}
                className={on ? "text-primary-foreground" : "text-muted-foreground"}
              />
            </g>
          )
        })}
      </svg>
      <span
        className="absolute flex h-8 -translate-x-1/2 -translate-y-full items-center rounded-md border bg-stage-card px-2.5 text-xs font-medium whitespace-nowrap"
        style={{ left: `${(nameX / 360) * 100}%`, top: `${(nameY / 240) * 100}%` }}
      >
        {t(formats[TURNED_TO].id)}
      </span>
    </Bleed>
  )
}

/* The comment pin: the number is the citation's, and the thread it opens is
   the verse itself, with a field to ask it something. */
function CitationPicture() {
  const t = useTranslations("home.library.pictures.citation")
  return (
    <div className="relative w-full max-w-72 pt-4 pl-4 text-xs">
      <span className="absolute top-0 left-0 flex size-8 items-center justify-center bg-primary text-sm font-semibold text-primary-foreground">
        1
      </span>
      <div className="flex flex-col overflow-hidden rounded-lg border bg-stage-card">
        <div className="flex h-9 items-center justify-end gap-2.5 border-b px-3 text-muted-foreground">
          <DotsThreeIcon className="size-4" />
          <CheckCircleIcon className="size-4" />
          <XIcon className="size-3.5" />
        </div>
        <div className="flex flex-col gap-2.5 p-3">
          <div className="flex items-baseline justify-between gap-3 text-muted-foreground">
            <span className="truncate">Bodhicaryāvatāra</span>
            <span className="shrink-0 tabular-nums">8.129</span>
          </div>
          <p className="text-sm leading-normal">Whatever joy there is in this world comes from wishing others to be happy.</p>
          <div className="flex h-9 items-center gap-2 rounded-md border p-0.5 pl-2.5">
            <span className="truncate text-muted-foreground">{t("ask")}</span>
            <span className="ml-auto flex h-full w-8 shrink-0 rounded-sm items-center justify-center bg-primary/60 text-primary-foreground">
              <ArrowUpIcon className="size-3.5" />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

/** The quotes a draft leans on. Each is a box as wide as its words, measured
    at this size: change the words and the width goes with them. */
const quotes = [
  { text: "Śāntideva, 8.129", width: 116 },
  { text: "“Happiness is the path”", width: 157 },
  { text: "Tokmé Zangpo, v. 11", width: 138 },
  { text: "Langri Thangpa, v. 1", width: 138 },
]

/* The annotations: a reviewer's pen on a list of quotes. Three name their
   verse; the fourth is a line the Buddha is often given and never said, and
   the empty place under them is waiting for a real one.

   One drawing in one coordinate space, so the arrows still land on their
   boxes when the cell is narrow and the whole picture is smaller. The
   first note is two lines of handwriting: its message says where the line
   turns, and there is room for about a dozen Latin letters on each. */
function CheckPicture() {
  const t = useTranslations("home.library.pictures.check")
  return (
    <svg viewBox="0 0 304 192" className="w-full max-w-80 text-xs">
      {quotes.map((quote, index) => (
        <g key={quote.text} transform={`translate(0 ${index * 40})`}>
          <rect x={0.5} y={0.5} width={quote.width} height={31} className="fill-stage-card stroke-border" />
          <text x={12} y={20} className="fill-muted-foreground">
            {quote.text}
          </text>
        </g>
      ))}
      <rect x={0.5} y={160.5} width={150} height={31} strokeDasharray="5 4" className="fill-none stroke-muted-foreground/60" />

      <g className="fill-primary text-[1.375rem]" style={penStyle} textAnchor="middle">
        {t("neverSaid")
          .split("\n")
          .map((line, index) => (
            <text key={line} x={246} y={18 + index * 22}>
              {line}
            </text>
          ))}
        <text x={244} y={120}>
          {t("addSource")}
        </text>
      </g>
      <g fill="none" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="stroke-primary">
        <path d="M262 48C266 78 218 76 169 59" />
        <path d="M174.9 65.9 169 59l8.9-1.6" />
        <path d="M262 128c26 22-32 52-100 49" />
        <path d="M169.6 181.8 162 177l8-4.2" />
      </g>
    </svg>
  )
}

/* The pasted page: the folio the verse was taken from, framed like a
   screenshot, with the cited couplet marked and two things to do with it. */
function OriginalPicture() {
  const t = useTranslations("home.library.pictures.original")
  return (
    <div className="flex w-full max-w-72 flex-col items-center gap-3 text-xs">
      <div className="w-full rounded-lg border bg-stage-card p-1.5">
        {/* A pecha's page: wide, with a ruled red margin. */}
        <div
          lang="bo"
          className="flex flex-col items-center gap-2 rounded-md border border-primary/35 bg-foreground/5 px-3 py-4 text-center"
        >
          <span className="text-[0.625rem] text-muted-foreground">༄༅། །བྱང་ཆུབ་སེམས་དཔའི་སྤྱོད་པ་ལ་འཇུག་པ།</span>
          <p className="text-[0.8125rem] leading-[1.9]">
            <span className="inline-block bg-primary/15 px-2">
              འཇིག་རྟེན་བདེ་བ་ཇི་སྙེད་པ། །
              <br />
              དེ་ཀུན་གཞན་བདེ་འདོད་ལས་བྱུང་། །
            </span>
            <br />
            འཇིག་རྟེན་སྡུག་བསྔལ་ཇི་སྙེད་པ། །
            <br />
            དེ་ཀུན་རང་བདེ་འདོད་ལས་བྱུང་། །
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 text-muted-foreground">
        <span className="flex h-8 items-center gap-1.5 rounded-md border bg-stage-card px-2.5">
          <BookOpenIcon className="size-3.5" />
          {t("open")}
        </span>
        <span className="flex h-8 items-center gap-1.5 rounded-md border bg-stage-card px-2.5">
          <CopyIcon className="size-3.5" />
          {t("copy")}
        </span>
      </div>
    </div>
  )
}

/* `id` is the cell's name in the messages (home.library.cells), where its
   name and its sentence are. */
type Cell = {
  id: "ask" | "scenes" | "skill" | "citations" | "check" | "original"
  picture: ReactNode
}

/* `id` is also the row's name in the messages (home.library.rows), where
   its heading and the line beside it are. */
const rows: {
  id: "stories" | "grounding"
  /** The cells' pictures stand on the floor and run off its foot, in place of sitting in the middle. */
  bleed?: boolean
  cells: Cell[]
}[] = [
  {
    id: "stories",
    bleed: true,
    cells: [
      { id: "ask", picture: <AskPicture /> },
      { id: "scenes", picture: <ScenesPicture /> },
      { id: "skill", picture: <SkillPicture /> },
    ],
  },
  {
    id: "grounding",
    cells: [
      { id: "citations", picture: <CitationPicture /> },
      { id: "check", picture: <CheckPicture /> },
      { id: "original", picture: <OriginalPicture /> },
    ],
  },
]

export function Library() {
  const t = useTranslations("home.library")

  return (
    <div className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-20 px-5 py-20 sm:gap-28 sm:px-8 sm:py-28">
        {rows.map((row) => (
          <section key={row.id} id={row.id} aria-labelledby={`${row.id}-heading`}>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-16">
              <h2
                id={`${row.id}-heading`}
                className="text-2xl leading-[1.2] font-heading font-semibold tracking-tight text-balance sm:text-3xl lg:shrink-0"
              >
                {t(`rows.${row.id}.heading`)}
              </h2>
              <p className="max-w-lg text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg lg:text-right">
                {t(`rows.${row.id}.lede`)}
              </p>
            </div>

            {/* Each cell is the studio floor itself, with the picture's
                cards standing on it. The sentence is darker than the muted
                grey used on the page: that grey is under 4.5:1 on the floor. */}
            <ul className="mt-10 grid grid-cols-1 gap-4 sm:mt-14 lg:grid-cols-3">
              {row.cells.map((cell) => (
                <li key={cell.id} className="flex min-w-0 flex-col bg-stage">
                  <div className="flex flex-col gap-1.5 px-6 pt-6">
                    <h3 className="text-base font-heading font-semibold tracking-tight">{t(`cells.${cell.id}.title`)}</h3>
                    <p className="text-sm leading-relaxed text-pretty text-foreground/70">{t(`cells.${cell.id}.body`)}</p>
                  </div>
                  <div
                    aria-hidden="true"
                    className={cn("relative mt-auto h-80 overflow-hidden", !row.bleed && "flex items-center justify-center p-6")}
                  >
                    {cell.picture}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
