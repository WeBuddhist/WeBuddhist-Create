"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { useTranslations } from "next-intl"

/**
 * The scroll-driven hero.
 *
 * The page hero is one card on a much larger canvas. At the top of the page the
 * camera sits on that card, so it fills the viewport and reads as an ordinary
 * hero. Scrolling pulls the camera back: the card shrinks into place among the
 * studio's other cards, and the viewport itself closes in to become the studio
 * window.
 *
 * Nothing here is transformed until the first scroll, so the server-rendered
 * markup is already the resting state. Reduced motion and very short viewports
 * never enter the zoom (see the `zoomable` variant in globals.css).
 */

/** Must match the `zoomable` custom variant in globals.css. */
const ZOOMABLE_QUERY = "(prefers-reduced-motion: no-preference) and (min-height: 520px)"

/** Where the window finally sits inside the stage. Shared by two layers. */
const WINDOW_INSET = "absolute inset-x-3 top-[max(0.75rem,5svh)] mx-auto max-w-330 sm:inset-x-8"

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const smoothstep = (value: number) => value * value * (3 - 2 * value)

type Metrics = {
  /** Scroll distance the zoom plays over. */
  travel: number
  /** Scale of the canvas once the camera has pulled all the way back. */
  endScale: number
  /** Top-left corner of the hero card at that point, in stage pixels. */
  endX: number
  endY: number
  /** How far each edge of the viewport closes in to become the window. */
  inset: { top: number; right: number; bottom: number; left: number }
}

export function HeroStage({
  children,
  canvas,
  label,
}: {
  /** The page hero. Interactive only while the camera rests on it. */
  children: ReactNode
  /** The cards around the hero. Decorative. */
  canvas: ReactNode
  /** Name shown above the hero card once it is one card among many. */
  label: string
}) {
  const sectionRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const selectionRef = useRef<HTMLDivElement>(null)
  const outlineRef = useRef<HTMLDivElement>(null)
  const progressRef = useRef(0)
  const t = useTranslations("home.heroStage")

  useEffect(() => {
    const section = sectionRef.current
    const stage = stageRef.current
    const slot = slotRef.current
    const frame = frameRef.current
    const world = worldRef.current
    const selection = selectionRef.current
    const outline = outlineRef.current
    if (!section || !stage || !slot || !frame || !world || !selection || !outline) {
      return
    }

    const zoomable = window.matchMedia(ZOOMABLE_QUERY)
    let metrics: Metrics | null = null
    let frameId = 0
    let zoomed = false

    const measure = () => {
      const stageWidth = stage.clientWidth
      const stageHeight = stage.clientHeight
      const narrow = stageWidth < 640

      // The hero card ends up a third of the window wide on desktop and about
      // half on a phone, and never taller than half of the window.
      const endScale = Math.min((slot.offsetWidth * (narrow ? 0.54 : 0.36)) / stageWidth, (slot.offsetHeight * 0.5) / stageHeight)

      metrics = {
        travel: section.offsetHeight - stageHeight,
        endScale,
        endX: slot.offsetLeft + (slot.offsetWidth - stageWidth * endScale) / 2,
        endY: slot.offsetTop + (slot.offsetHeight - stageHeight * endScale) / 2,
        inset: {
          top: slot.offsetTop,
          right: stageWidth - slot.offsetLeft - slot.offsetWidth,
          bottom: stageHeight - slot.offsetTop - slot.offsetHeight,
          left: slot.offsetLeft,
        },
      }

      // The surrounding cards are authored at their final on-screen size and
      // magnified by the inverse of the end scale, so they land at exactly 1:1.
      // Written here, on resize, and never per frame.
      world.style.setProperty("--k", ((narrow ? 0.8 : 1) / endScale).toFixed(4))
    }

    const render = () => {
      frameId = 0
      if (!metrics) return

      const { travel, endScale, endX, endY, inset } = metrics
      const progress = zoomable.matches && travel > 0 ? clamp01(-section.getBoundingClientRect().top / travel) : 0
      progressRef.current = progress

      // The timeline fills the whole scroll distance: the window finishes
      // forming at the same moment the stage lets go, so no scrolling is spent
      // on a picture that has stopped changing.

      // Camera. Scale is interpolated geometrically so the zoom reads as a
      // constant speed, and eases off as it settles. Position follows scale,
      // which keeps the zoom anchored to one fixed point on the canvas.
      const linear = clamp01(progress / 0.94)
      const eased = linear * (1.5 - 0.5 * linear)
      const scale = Math.pow(endScale, eased)
      const shift = endScale < 1 ? (1 - scale) / (1 - endScale) : 0
      world.style.transform =
        progress === 0 ? "" : `translate(${(endX * shift).toFixed(2)}px, ${(endY * shift).toFixed(2)}px) scale(${scale.toFixed(5)})`

      // The viewport closes in to become the studio window.
      const close = smoothstep(clamp01((progress - 0.4) / 0.6))
      frame.style.clipPath =
        close === 0
          ? ""
          : `inset(${(inset.top * close).toFixed(2)}px ${(inset.right * close).toFixed(2)}px ${(inset.bottom * close).toFixed(2)}px ${(inset.left * close).toFixed(2)}px)`

      selection.style.opacity = String(clamp01((progress - 0.1) / 0.19))

      // The window's border fades in over the last of the closing.
      outline.style.opacity = String(clamp01((close - 0.8) / 0.2))

      // The hero stops taking clicks as soon as the camera starts to move.
      const nextZoomed = progress > 0.01
      if (nextZoomed !== zoomed) {
        zoomed = nextZoomed
        stage.toggleAttribute("data-zoomed", zoomed)
      }
    }

    const schedule = () => {
      if (!frameId) frameId = requestAnimationFrame(render)
    }
    const remeasure = () => {
      measure()
      render()
    }

    remeasure()
    window.addEventListener("scroll", schedule, { passive: true })
    zoomable.addEventListener("change", remeasure)
    const observer = new ResizeObserver(remeasure)
    observer.observe(stage)

    return () => {
      window.removeEventListener("scroll", schedule)
      zoomable.removeEventListener("change", remeasure)
      observer.disconnect()
      cancelAnimationFrame(frameId)
    }
  }, [])

  return (
    <section ref={sectionRef} aria-label={t("label")} className="relative zoomable:h-[250svh]">
      <div
        ref={stageRef}
        className="group/stage relative min-h-svh overflow-hidden bg-background zoomable:sticky zoomable:top-0 zoomable:h-svh"
      >
        {/* Measured only: the rectangle the window settles into. */}
        <div ref={slotRef} aria-hidden="true" className={`${WINDOW_INSET} pointer-events-none bottom-[max(0.75rem,5svh)]`} />

        <div
          ref={frameRef}
          className="relative flex min-h-svh flex-col overflow-hidden bg-stage group-data-zoomed/stage:pointer-events-none group-data-zoomed/stage:select-none zoomable:absolute zoomable:inset-0 zoomable:min-h-0"
        >
          <div ref={worldRef} className="relative flex flex-1 origin-top-left flex-col [--k:3] zoomable:absolute zoomable:inset-0">
            <div
              className="relative flex flex-1 flex-col bg-background zoomable:absolute zoomable:inset-0"
              onFocusCapture={() => {
                // Tabbing back into the hero while it is a small card on the
                // canvas brings the camera back to it.
                if (progressRef.current > 0.01) {
                  sectionRef.current?.scrollIntoView({
                    block: "start",
                    behavior: "instant",
                  })
                }
              }}
            >
              {children}
            </div>

            <div
              ref={selectionRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-0 outline-[calc(var(--k)*2px)] outline-primary"
            >
              <span className="absolute bottom-full left-0 block pb-2 text-[0.8125rem] leading-none font-medium text-primary zoom-(--k)">
                {label}
              </span>
            </div>

            <div aria-hidden="true" inert>
              {canvas}
            </div>
          </div>
        </div>

        <div
          ref={outlineRef}
          aria-hidden="true"
          className={`${WINDOW_INSET} pointer-events-none bottom-[max(0.75rem,5svh)] rounded-xl border opacity-0`}
        />
      </div>
    </section>
  )
}
