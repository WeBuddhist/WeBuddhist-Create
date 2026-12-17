"use client"

import { useLayoutEffect, useRef, type ComponentProps } from "react"
import { cn } from "cn"

/** The smallest the words are made, as a part of their chosen size. Past it, what does not fit is cut off. */
const SMALLEST = 0.35

/* Words that stay inside their box: set at the size chosen, or, when they
   would run over, at the largest size at which they do not. The size is
   `--fit`, which the words multiply their own by (opening.tsx). Measured
   again when the box changes size or a face arrives. */
export function FittedWords({
  children,
  content,
  className,
  onFit,
  ...props
}: Omit<ComponentProps<"div">, "content"> & {
  children: React.ReactNode
  /** Changes whenever the words or their look do, to have them measured again. */
  content: string
  /** Told the part of the chosen size the words came out at: 1 when they fit as they are. */
  onFit?: (fit: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const words = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const outer = box.current
    const inner = words.current
    if (!outer || !inner) return
    const fits = (fit: number) => {
      outer.style.setProperty("--fit", String(fit))
      const { paddingTop, paddingBottom } = getComputedStyle(outer)
      // Too wide is a word longer than the box, where words are not to be broken.
      if (inner.scrollWidth > inner.clientWidth + 1) return false
      return inner.offsetHeight <= outer.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom) + 1
    }
    const measure = () => {
      if (outer.clientHeight === 0) return
      let fit = 1
      if (!fits(1)) {
        let [low, high] = [SMALLEST, 1]
        for (let step = 0; step < 7; step++) {
          const middle = (low + high) / 2
          if (fits(middle)) low = middle
          else high = middle
        }
        fit = low
        fits(fit)
      }
      onFit?.(fit)
    }
    measure()
    const resized = new ResizeObserver(measure)
    resized.observe(outer)
    document.fonts.addEventListener("loadingdone", measure)
    return () => {
      resized.disconnect()
      document.fonts.removeEventListener("loadingdone", measure)
    }
  }, [content, onFit])

  return (
    <div {...props} ref={box} className={cn("flex min-h-0 min-w-0 flex-col overflow-hidden", className)}>
      <div ref={words} className="shrink-0">
        {children}
      </div>
    </div>
  )
}
