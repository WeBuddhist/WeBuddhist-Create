"use client"

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent,
  type RefObject,
} from "react"
import { cn } from "cn"

import { CoverView, OpeningView } from "@/components/storybook/opening"
import { acrossAt, anglesOf, ease, FAR, kindOf, progressAt, type LeafKind, type PageTurner } from "@/components/storybook/page-turner"
import type { MediaView } from "@/lib/media-rules"
import { pageRatio, type Book } from "@/lib/storybook/rules"

/* The storybook as a thing to leaf through. Each place of the book (the
   cover, each opening, the back cover) is drawn once, flat, by the same
   components as everywhere else, and lies in a pile; the one open is on top. A turning
   leaf is made of narrow strips, each a copy of its slice of the page, set
   at its own angle, so that the paper bends; it is there only while it is
   in the air. So what is read is always the page itself, sharp and whole.

   On a wide screen everything turns over the spine: a page, its back the
   next one, and the two covers, stiff, each with the page that is on the
   inside of it. The stage is as wide as the open book. Closed, the book is
   on one half of it, and the stage is moved so that it is in the middle. On
   a narrow screen, where an opening is one tall sheet, the sheet turns over
   its left edge and away, and so does the cover.

   Nothing is redrawn by React while a leaf moves: the turner calls `paint`
   with how far over it is, and that writes transforms and opacities alone. */

/** How far the eye is from the book, in widths of the book. */
const EYE = 4
/** How far the pointer moves before it is turning a page and not pressing. */
const SLOP = 6

/** How far a strip goes on under the next, in pixels. */
const OVERLAP = 2

const STRIPS: Record<LeafKind, number> = { leaf: 26, board: 1, sheet: 16, lid: 1 }

/** How much larger the covers are than the pages, which lie a little inside them. */
const BOARD = 1.016
const boards = { "--board": BOARD, "--page-in-board": 1 / BOARD } as CSSProperties

type Pages = {
  book: Book
  pictureOf: (id: string | null) => MediaView | null
}

export function TurningBook({ turner, narrow, book, pictureOf }: Pages & { turner: PageTurner; narrow: boolean }) {
  const standing = useSyncExternalStore(turner.subscribe, turner.read, turner.read)
  const stage = useRef<HTMLDivElement>(null)
  const last = book.openings.length + 1
  // The book may have got shorter since, and the turner is told only after this.
  const place = Math.min(standing.place, last)
  const low = standing.low !== null && standing.low < last ? standing.low : null
  const kind = low === null ? null : kindOf(low, last, narrow)
  const spine = kind === "leaf" || kind === "board"
  const closed = low === null && (place === 0 || place === last)
  const hold = useHold(turner, narrow, last)
  // The pages on either side are laid out ahead, once the first one is on the screen.
  const started = useStarted()

  const piled = Array.from({ length: last + 1 }, (_, at) => at).filter(
    (at) => at === place || (started && (Math.abs(at - place) === 1 || at === low || at - 1 === low)),
  )
  /** Which part of a place is seen: all, the half the leaf in the air is not over, or nothing. A closed book has no other half. */
  const shown = (at: number) => {
    if (low === null) return at === place ? "all" : "none"
    if (at === low + 1) return !spine ? "all" : at === last ? "none" : low === 0 ? "right" : "all"
    return at === low && spine && low > 0 ? "left" : "none"
  }

  // While a cover is in the air the leaf moves these, so they are not React's to write.
  useLayoutEffect(() => {
    if (low === null && stage.current) settle(stage.current, place === last ? "back" : "front", closed ? 0 : 1)
  }, [low, place, last, closed])

  return (
    <div
      ref={stage}
      {...hold}
      className={cn(
        "@container relative z-10 w-full cursor-grab touch-pan-y select-none active:cursor-grabbing max-sm:transform-none!",
        "max-sm:shadow-[0_1px_2px_rgb(0_0_0/0.12),0_18px_40px_-18px_rgb(0_0_0/0.35)]",
        // Beside the closed book there is nothing to take hold of.
        closed && "sm:pointer-events-none",
      )}
      // How it is before any script has run: closed, in the middle. It never changes, so React leaves it to settle().
      style={CLOSED}
    >
      <Boards
        left={low === null ? !closed : low > 0}
        right={low === null ? !closed : low + 1 < last}
        place={low === null ? place : low + 0.5}
        book={book}
        picture={pictureOf(book.cover.pictureId)}
      />
      {piled.map((at) => {
        const part = shown(at)
        return (
          <div
            key={at}
            inert={at !== place}
            className={cn(
              "inset-x-0 top-0",
              // One that is not seen keeps its size and its fitted words, but takes no room.
              at === place ? "relative" : "absolute",
              part === "none" && (at === place ? "invisible" : "invisible h-0 overflow-hidden"),
              // Two sheets of a phone can differ in height: neither hangs out under the book.
              low !== null && !spine && part === "all" && "max-h-full overflow-hidden",
              part === "left" && "z-10 [clip-path:inset(0_50%_0_0)]",
              part === "right" && "[clip-path:inset(0_0_0_50%)]",
              (at === 0 || at === last) && "sm:scale-(--board)",
              part === "all" && "motion-reduce:animate-in motion-reduce:duration-200 motion-reduce:fade-in-0",
            )}
          >
            <PlaceView at={at} last={last} book={book} pictureOf={pictureOf} />
          </div>
        )
      })}
      {low !== null && kind !== null ? (
        <Leaf
          key={`${low} ${kind}`}
          turner={turner}
          stage={stage}
          low={low}
          kind={kind}
          book={book}
          picture={pictureOf(book.cover.pictureId)}
        />
      ) : null}
    </div>
  )
}

const CLOSED = { ...boards, transform: "translateX(-25%)" } as CSSProperties

/* Puts the book in the middle. `closed` is the cover that is or was up, the
   front one or the back one, and `open` how far over it is, 0 to 1. Closed,
   the book is half as wide as the stage, and on one side of it. The shadow
   of the half that is not there comes as the cover goes down on it. */
function settle(stage: HTMLElement, closed: "front" | "back", open: number) {
  stage.style.transform = open === 1 ? "none" : `translateX(${(closed === "front" ? -25 : 25) * (1 - ease(open))}%)`
  const down = Math.max(0, -Math.cos(Math.PI * open))
  for (const ground of stage.querySelectorAll<HTMLElement>("[data-ground]")) {
    const there = ground.dataset.ground === (closed === "front" ? "right" : "left") ? 1 : down
    ground.style.transform = `scale(${BOARD * there}, ${BOARD})`
    ground.style.opacity = String(there)
  }
}

/** One place of the book, flat, with the light of a book lying open on it. A cover is on the half of it that it has to itself. */
function PlaceView({ at, last, book, pictureOf }: Pages & { at: number; last: number }) {
  const pictures = useRef<HTMLDivElement>(null)
  const opening = book.openings[at - 1]
  const first = at === 0 ? book.openings[0] : undefined
  const picture = pictureOf(opening ? opening.pictureId : book.cover.pictureId)
  const url = picture?.url

  // Ready to be shown in the frame it is turned to, not the one after.
  useEffect(() => {
    for (const image of pictures.current?.querySelectorAll("img") ?? []) {
      image.decoding = "sync"
      image.decode().catch(() => undefined)
    }
  }, [url])

  return (
    <div ref={pictures} data-place={at} className="relative">
      {opening ? (
        <>
          <OpeningView whole={book} opening={opening} picture={picture} stacks />
          <div aria-hidden className={cn("pointer-events-none absolute inset-0 max-sm:hidden", GUTTER)} />
        </>
      ) : (
        <div className={cn("pointer-events-auto relative overflow-hidden sm:w-1/2", at === 0 ? cn("sm:ml-auto", OUTER.right) : OUTER.left)}>
          {at === last ? (
            <div className="relative w-full" style={{ aspectRatio: pageRatio(book.format) }}>
              <Binding left book={book} picture={picture} />
            </div>
          ) : (
            // On a narrow screen the first page is the words over the picture, taller than one page: the cover is as tall
            // as it, as a book's cover is as large as its pages. An unseen copy of that page gives the height.
            <div className="grid *:[grid-area:1/1]">
              {first ? (
                <div aria-hidden inert className="invisible sm:hidden">
                  <OpeningView whole={book} opening={first} picture={pictureOf(first.pictureId)} stacks />
                </div>
              ) : null}
              <CoverView whole={book} cover={book.cover} picture={picture} fills />
            </div>
          )}
          <div aria-hidden className={cn("pointer-events-none absolute inset-0", at === 0 ? HINGE.front : HINGE.back)} />
        </div>
      )}
    </div>
  )
}

/* Where the pages go down into the spine, and the groove a cover bends at. */
const GUTTER =
  "bg-[linear-gradient(to_right,transparent_47.4%,rgb(0_0_0/0.015)_48.8%,rgb(0_0_0/0.07)_50%,rgb(0_0_0/0.015)_50.9%,transparent_52%)]"
const HINGE = {
  front:
    "bg-[linear-gradient(to_right,rgb(0_0_0/0.2),rgb(0_0_0/0.03)_1.4%,transparent_3%,rgb(0_0_0/0.15)_4.3%,rgb(255_255_255/0.15)_5.1%,transparent_6.4%)]",
  back: "bg-[linear-gradient(to_left,rgb(0_0_0/0.2),rgb(0_0_0/0.03)_1.4%,transparent_3%,rgb(0_0_0/0.15)_4.3%,rgb(255_255_255/0.15)_5.1%,transparent_6.4%)]",
}
/** The corners away from the spine. */
const OUTER = { left: "sm:rounded-l-[0.4cqw]", right: "sm:rounded-r-[0.4cqw]" }

type Bound = { book: Book; picture: MediaView | null }

/* What the book is bound in: the colours of its cover's picture, run
   together, or a darker paper where it has none. The left side is the right
   one mirrored, so that they meet at the spine in the same colours. */
function Binding({ book, picture, left = false }: Bound & { left?: boolean }) {
  const { paper, ink } = book.style
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden" style={{ backgroundColor: `color-mix(in oklab, ${paper} 65%, ${ink})` }}>
      {picture?.url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed link to the creator's own bucket, good for an hour.
        <img
          src={picture.url}
          alt=""
          className={cn("size-full scale-200 object-cover blur-[8cqw] brightness-85 saturate-150", left && "-scale-x-200")}
        />
      ) : null}
    </div>
  )
}

/* What lies under the open pages: the book's shadow, the insides of its two
   covers, which stand out a little all round, and on them the edges of the
   pages: as many on either side as have been read, and are still to come.
   The first page and the last are on the covers themselves. */
function Boards({ left, right, place, book, picture }: Bound & { left: boolean; right: boolean; place: number }) {
  const pages = book.openings.length
  // A thin book has thin sides.
  const full = Math.min(1, pages / 8)
  const read = pages > 1 ? Math.min(1, Math.max(0, (place - 1) / (pages - 1))) : 0
  const ground = "absolute inset-y-0 w-1/2 shadow-[0_1px_3px_rgb(0_0_0/0.16),0_18px_40px_-18px_rgb(0_0_0/0.4)]"
  const board = "absolute inset-y-0 w-1/2 scale-(--board) overflow-hidden"
  const edges =
    "absolute inset-y-[2px] w-[0.55cqw] bg-(--paper) bg-[repeating-linear-gradient(to_right,rgb(0_0_0/0.2)_0_1px,rgb(0_0_0/0.04)_1px_3px)] transition-transform duration-500 ease-out-strong"
  return (
    <div aria-hidden className="pointer-events-none max-sm:hidden" style={{ "--paper": book.style.paper } as CSSProperties}>
      <div data-ground="left" className={cn(ground, "left-0 origin-right opacity-0", OUTER.left)} />
      <div data-ground="right" className={cn(ground, "right-0 origin-left", OUTER.right)} />
      <div className={cn(board, "left-0 origin-right", OUTER.left, !left && "invisible")}>
        <Binding left book={book} picture={picture} />
      </div>
      <div className={cn(board, "right-0 origin-left", OUTER.right, !right && "invisible")}>
        <Binding book={book} picture={picture} />
      </div>
      <div className={cn(edges, "right-full origin-right", !left && "invisible")} style={{ transform: `scaleX(${full * read})` }} />
      <div className={cn(edges, "left-full origin-left", !right && "invisible")} style={{ transform: `scaleX(${full * (1 - read)})` }} />
    </div>
  )
}

/* The leaf in the air. Its faces are filled with copies of the two pages as
   they lie in the pile, so the words keep the size they were fitted at and
   nothing is measured or fetched again. The strips overlap a little,
   or light would show between them. Further out is always nearer the eye, so
   the order they are written in is the order they are seen in. A cover is
   one stiff strip, larger than the page that is on the inside of it. */
function Leaf({
  turner,
  stage,
  low,
  kind,
  book: whole,
  picture,
}: Bound & { turner: PageTurner; stage: RefObject<HTMLDivElement | null>; low: number; kind: LeafKind }) {
  const root = useRef<HTMLDivElement>(null)
  const count = STRIPS[kind]
  const halves = kind === "leaf" || kind === "board"
  /** Which cover this is, if it is one that turns over the spine. */
  const cover = kind !== "board" ? null : low === 0 ? "front" : "back"
  // Lengths are parts of the book's width (cqw), so that it keeps its shape when the window changes.
  const page = halves ? 50 : 100
  const strip = page / count

  useLayoutEffect(() => {
    const leaf = root.current
    const book = stage.current
    if (!leaf || !book) return
    const pageAt = (at: number) => book.querySelector<HTMLElement>(`[data-place="${at}"]`)
    const [from, to] = [pageAt(low), pageAt(low + 1)]
    if (!from || !to) return

    const all = (name: string) => [...leaf.querySelectorAll<HTMLElement>(`[data-${name}]`)]
    for (const copy of all("copy")) {
      const source = copy.dataset.copy === "front" ? from : to
      copy.replaceChildren(...[...source.childNodes].map((node) => node.cloneNode(true)))
      for (const image of copy.querySelectorAll("img")) image.decoding = "sync"
    }
    const [fronts, backs] = [all("front"), all("back")]
    const [under] = all("under")
    const [over] = all("over")

    const detach = turner.attach((progress, flex) => {
      const width = book.clientWidth
      const [before, after] = [from.offsetHeight, to.offsetHeight]
      leaf.style.height = `${before}px`
      // The book goes from the height of one to that of the other with the leaf.
      book.style.height = before === after ? "" : `${before + (after - before) * progress}px`

      if (cover) settle(book, cover, cover === "front" ? progress : 1 - progress)

      const angles = anglesOf(kind, progress, flex, count)
      const step = (width * strip) / 100
      // The eye is over the middle of the book, wherever the hinge is.
      const aside = halves ? 0 : width / 2
      let [x, z] = [0, 0]
      angles.forEach((angle, index) => {
        const at = `translateX(${aside}px) perspective(${EYE * width}px) translateX(${-aside}px) translate3d(${x}px, 0, ${z}px) rotateY(${-angle}rad)`
        const size = cover ? ` scale(${BOARD})` : ""
        fronts[index].style.transform = at + size
        backs[index].style.transform = `${at}${size} translateX(${backs[index].offsetWidth}px) rotateY(180deg)`
        // The light is above and to the left: the side turned from it is the darker. The strip itself is
        // darkened, since a shade laid over it blends with it at the edges, and each join shows as a line.
        fronts[index].style.filter = `brightness(${1 - 0.07 * Math.sin(angle)})`
        backs[index].style.filter = `brightness(${1 - 0.13 * Math.sin(angle)})`
        x += step * Math.cos(angle)
        z += step * Math.sin(angle)
      })

      if (!halves) {
        // Turned over the edge, it goes out of sight on its way off the screen.
        const gone = Math.min(1, Math.max(0, (FAR[kind] * progress - 1.25) / (FAR[kind] - 1.3)))
        for (const face of [...fronts, ...backs]) face.style.opacity = String(1 - gone)
      }
      // The leaf's shadow: on the page it is leaving, then on the one it comes down on. Beside a closed book there is none.
      const reach = x / ((width * page) / 100)
      under.style.transform = `scaleX(${Math.min(1, Math.max(0, reach) * 1.1 + 0.04)})`
      under.style.opacity = cover === "back" ? "0" : String(Math.sqrt(Math.max(0, reach)))
      over.style.transform = `scaleX(${Math.min(1, Math.max(0, -reach) * 1.1 + 0.04)})`
      over.style.opacity = halves && cover !== "front" ? String(Math.sqrt(Math.max(0, -reach))) : "0"
    })
    return () => {
      detach()
      book.style.height = ""
    }
  }, [turner, stage, low, kind, cover, count, halves, page, strip])

  const face = "absolute inset-y-0 left-0 origin-left overflow-hidden backface-hidden will-change-[transform,filter]"
  /** The page on the inside of a cover lies within it, and the cover shows all round. */
  const inside = "scale-(--page-in-board)"
  return (
    <div
      ref={root}
      aria-hidden
      inert
      className="pointer-events-none absolute top-0 z-20"
      style={{ left: halves ? "50%" : 0, width: `${page}cqw`, "--paper": whole.style.paper } as CSSProperties}
    >
      <div
        data-under
        className="absolute inset-y-0 left-0 w-full origin-left bg-[linear-gradient(to_right,rgb(0_0_0/0.22),rgb(0_0_0/0.14)_75%,transparent)]"
      />
      <div
        data-over
        className="absolute inset-y-0 right-full w-full origin-right bg-[linear-gradient(to_left,rgb(0_0_0/0.22),rgb(0_0_0/0.14)_75%,transparent)]"
      />
      {Array.from({ length: count }, (_, index) => {
        const spare = index < count - 1 ? OVERLAP : 0
        const width = `calc(${strip}cqw + ${spare}px)`
        const from = index * strip
        return (
          <div key={index}>
            <div data-front className={cn(face, "bg-(--paper)", cover && OUTER.right)} style={{ width }}>
              {cover === "back" ? <Binding book={whole} picture={picture} /> : null}
              <div
                data-copy="front"
                className={cn("absolute top-0 w-[100cqw]", cover === "back" && inside)}
                style={{ left: `${-(halves ? 50 + from : from)}cqw` }}
              />
            </div>
            <div data-back className={cn(face, "bg-(--paper)", cover && OUTER.left)} style={{ width }}>
              {cover === "front" ? <Binding left book={whole} picture={picture} /> : null}
              {halves ? (
                <div
                  data-copy="back"
                  className={cn("absolute top-0 w-[100cqw]", cover === "front" && inside)}
                  style={{ left: `calc(${-(50 - from - strip)}cqw + ${spare}px)` }}
                />
              ) : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}

type Hold = {
  pointer: number
  from: { x: number; y: number }
  /** Not yet known to be a drag; or which way the first pull was. Null where there is no page that way. */
  pull: { direction: 1 | -1; leaf: { across: number; reach: number; slide: number; kind: LeafKind } | null } | null
  trail: { at: number; progress: number }[]
}

/** How far a book gives, pulled where it has no more pages. */
const give = (by: number, room: number) => (by * room * 0.2) / (room + Math.abs(by))

/* Turning by hand. The paper stays under the pointer: the point of the page
   it took hold of is kept at the pointer's distance from the hinge, which
   itself moves while a cover is turned. Let go of, the leaf flies on as fast as it was going. A press without a pull
   turns the page it was on. */
function useHold(turner: PageTurner, narrow: boolean, last: number) {
  const held = useRef<Hold | null>(null)

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || held.current) return
    held.current = { pointer: event.pointerId, from: { x: event.clientX, y: event.clientY }, pull: null, trail: [] }
  }

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const hold = held.current
    if (hold?.pointer !== event.pointerId) return
    const stage = event.currentTarget
    const by = event.clientX - hold.from.x
    if (!hold.pull) {
      if (Math.abs(by) < SLOP || Math.abs(by) < Math.abs(event.clientY - hold.from.y)) return
      stage.setPointerCapture(event.pointerId)
      const direction = by < 0 ? 1 : -1
      const caught = turner.read().low !== null
      const progress = turner.take(direction)
      const { low } = turner.read()
      if (progress === null || low === null) hold.pull = { direction, leaf: null }
      else {
        const kind = kindOf(low, last, narrow)
        const spine = kind === "leaf" || kind === "board"
        const { left, width } = stage.getBoundingClientRect()
        const page = spine ? width / 2 : width
        const out = hold.from.x - left - (spine ? page : 0)
        // Held by the leaf itself, the point held is followed. Otherwise the pull is measured against a page.
        const onLeaf = !caught && (direction === 1 ? out > 0 : spine && out < 0)
        const reach = onLeaf ? Math.max(Math.abs(out), page * 0.35) : spine ? page : page * 0.6
        // A book opened or closed moves half a page aside.
        const slide = kind === "board" ? page / 2 / reach : 0
        hold.pull = { direction, leaf: { across: acrossAt(kind, progress, slide), reach, slide, kind } }
      }
    }
    const { direction, leaf } = hold.pull
    const pulled = by + direction * SLOP
    if (!leaf) {
      stage.style.transition = "none"
      stage.style.translate = `${give(pulled, stage.clientWidth)}px`
      return
    }
    const progress = progressAt(leaf.kind, leaf.across + pulled / leaf.reach, leaf.slide)
    turner.drag(progress)
    hold.trail = [...hold.trail.filter(({ at }) => event.timeStamp - at < 90), { at: event.timeStamp, progress }]
  }

  const end = (kept: boolean) => (event: PointerEvent<HTMLDivElement>) => {
    const hold = held.current
    if (hold?.pointer !== event.pointerId) return
    const stage = event.currentTarget
    held.current = null
    if (!hold.pull) {
      if (!kept) return
      const { left, width } = stage.getBoundingClientRect()
      const { wanted } = turner.read()
      // A closed book has one way to go, wherever it is pressed.
      const back = wanted >= last || (wanted > 0 && event.clientX - left < width * (narrow ? 0.3 : 0.5))
      turner.goTo(wanted + (back ? -1 : 1))
      return
    }
    if (!hold.pull.leaf) {
      stage.style.transition = "translate 350ms var(--ease-out-strong)"
      stage.style.translate = ""
      return
    }
    // Held still before it was let go, it has no speed: the trail is only of the last moment.
    const recent = hold.trail.filter(({ at }) => event.timeStamp - at < 90)
    const [first, latest] = [recent[0], recent[recent.length - 1]]
    const speed = recent.length > 1 && latest.at > first.at ? ((latest.progress - first.progress) / (latest.at - first.at)) * 1000 : 0
    turner.release(speed)
  }

  return {
    onPointerDown: down,
    onPointerMove: move,
    onPointerUp: end(true),
    onPointerCancel: end(false),
    onDragStart: (event: React.DragEvent) => event.preventDefault(),
  }
}

/** False on the server and for the first picture of the page, true from then on. */
function useStarted() {
  const [started, setStarted] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setStarted(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return started
}
