"use client"

import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type RefObject } from "react"
import { flushSync } from "react-dom"
import { useTranslations } from "next-intl"

import { ScriptText, sourceAnchor } from "@/components/script/script-text"
import { Sources } from "@/components/script/sources"
import { citedKeys, type ScriptSource } from "@/lib/script/rules"

/* A finished script's words with the passages they cite. On a wide screen
   the sources stand to the right of the words and scroll on their own,
   since a script can cite many; narrower, they follow the words.

   Beside the words, the panel of sources is never taller than what can be
   seen of it (useRoomBelow): a panel that ran past the foot of the window
   would hide its own end, with nothing left to scroll to reach it. When
   its list comes to an end, the wheel goes on to the page. Scrollbars are
   hidden in the studio, so the list fades at an edge that has more past it.

   A mark in the script leads to its source. Beside the words it moves the
   panel alone, so the reader keeps their place in the script. Elsewhere,
   and from another page, it is an ordinary link by the address's fragment. */

/** Where the sources stand beside the words: Tailwind's lg. */
const BESIDE = "(width >= 64rem)"
/** The space kept above and below the panel, in pixels: top-6. */
const EDGE = 24
/** What the panel keeps however little of the window is left for it, in pixels. */
const LEAST = 240

const onFragment = (changed: () => void) => {
  window.addEventListener("hashchange", changed)
  return () => window.removeEventListener("hashchange", changed)
}

export function ScriptWithSources({ body, sources, language }: { body: string; sources: ScriptSource[]; language: string | null }) {
  const t = useTranslations("script.scriptWithSources")
  const columns = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useRoomBelow(columns)

  const cited = citedKeys(body).filter((key) => sources.some((source) => source.key === key))
  const [open, setOpen] = useState<string[]>([])
  const [marked, setMarked] = useState<string | null>(null)
  const change = (key: string, shown: boolean) => setOpen((keys) => [...keys.filter((other) => other !== key), ...(shown ? [key] : [])])
  const mark = (key: string) => {
    setMarked(key)
    change(key, true)
  }

  // The source the address names, if it names one. Opening it is an answer
  // to the address changing, so it is done while rendering and not in an effect.
  const fragment = useSyncExternalStore(
    onFragment,
    () => window.location.hash,
    () => "",
  )
  const [followed, setFollowed] = useState("")
  if (fragment !== followed) {
    setFollowed(fragment)
    const named = cited.find((key) => fragment === `#${sourceAnchor(key)}`)
    if (named) mark(named)
  }

  function follow(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !window.matchMedia(BESIDE).matches) return
    const href = event.target instanceof Element ? event.target.closest("a")?.getAttribute("href") : null
    const key = cited.find((one) => href === `#${sourceAnchor(one)}`)
    const source = key && document.getElementById(sourceAnchor(key))
    if (!key || !source || !list.current) return
    event.preventDefault()
    flushSync(() => mark(key))
    source.focus({ preventScroll: true })
    list.current.scrollBy({
      top: source.getBoundingClientRect().top - list.current.getBoundingClientRect().top,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    })
  }

  return (
    <div ref={columns} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-10">
      <article lang={language ?? undefined} onClick={follow}>
        <ScriptText body={body} className="max-w-prose" />
      </article>
      <section
        aria-labelledby="sources-heading"
        className="flex min-h-0 flex-col gap-2 border-t pt-4 lg:sticky lg:top-6 lg:max-h-(--room-below,calc(100dvh-3rem)) lg:border-s lg:border-t-0 lg:ps-4 lg:pt-0"
      >
        <h3 id="sources-heading" className="px-2 font-heading text-sm font-medium">
          {t("title")}
          {cited.length > 0 ? <span className="ms-2 font-normal text-muted-foreground tabular-nums">{cited.length}</span> : null}
        </h3>
        {/* Positioned, so that the words only a screen reader is given scroll with their rows and do not lengthen the page. */}
        <div ref={list} className="relative min-h-0 lg:scroll-fade-y lg:overflow-y-auto lg:[--scroll-fade-t-size:0.75rem]">
          <Sources body={body} sources={sources} open={open} onOpenChange={change} marked={marked} />
        </div>
      </section>
    </div>
  )
}

/** Keeps `--room-below` on an element: the height between its top, or the window's once that has scrolled past, and the window's foot. */
function useRoomBelow(element: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const target = element.current
    if (!target) return
    const measure = () => {
      const top = Math.max(target.getBoundingClientRect().top, EDGE)
      target.style.setProperty("--room-below", `${Math.max(window.innerHeight - top - EDGE, LEAST)}px`)
    }
    measure()
    // Its tab being shown changes its size; what stands above it changing height changes the page's.
    const observer = new ResizeObserver(measure)
    observer.observe(target)
    observer.observe(document.body)
    window.addEventListener("scroll", measure, { passive: true })
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", measure)
      window.removeEventListener("resize", measure)
    }
  }, [element])
}
