/* A word passed around the browser tab: the creator's credits may have
   changed. Whatever has just asked the studio for something that takes
   credits says so (`creditsChanged`), and the sidebar, which shows what
   is left, reads it again (components/studio/credits-rows.tsx). It is an
   event on the window so that code outside React can say it too
   (lib/clipper/bring.ts). */

const EVENT = "studio:credits-changed"

export function creditsChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT))
}

/** Calls `listener` each time; returns the way to stop. */
export function onCreditsChanged(listener: () => void) {
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
