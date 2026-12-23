/* Saves the newest copy of something a little after it was last changed:
   one save at a time, and never an older copy after a newer one. What was
   changed while a save was going on is saved next. A save that did not get
   through leaves its copy to be saved again, with the next change or when
   asked. Knows nothing of React, of what is saved, or of the language the
   page is in: a failure that came with no words of its own has none here,
   and the page says so in its own. */

export type SaveState = { status: "saved" | "waiting" | "saving" } | { status: "failed"; message: string | null }

export type Autosave<T> = {
  /** Told the copy there is now. One it was told of last is no change. */
  changed: (value: T) => void
  /** Saves now what is still to be saved. True when nothing is left unsaved. */
  flush: () => Promise<boolean>
}

export function autosave<T>({
  saved,
  save,
  delayMs,
  onState,
}: {
  /** The copy that is saved to begin with. */
  saved: T
  save: (value: T) => Promise<void>
  delayMs: number
  onState: (state: SaveState) => void
}): Autosave<T> {
  let latest = saved
  let unsaved: { value: T } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<boolean> | null = null

  const run = async (): Promise<boolean> => {
    while (unsaved) {
      const next = unsaved
      unsaved = null
      onState({ status: "saving" })
      try {
        await save(next.value)
      } catch (error) {
        // A newer copy, if there is one, holds this one's changes too.
        unsaved ??= next
        onState({ status: "failed", message: error instanceof Error ? error.message : null })
        return false
      }
    }
    onState({ status: "saved" })
    return true
  }

  const flush = async () => {
    clearTimeout(timer)
    if (running) return running
    if (!unsaved) return true
    running = run().finally(() => {
      running = null
    })
    return running
  }

  return {
    changed(value) {
      if (value === latest) return
      latest = value
      unsaved = { value }
      clearTimeout(timer)
      // A save going on takes the newest copy by itself when it is done.
      if (running) return
      onState({ status: "waiting" })
      timer = setTimeout(() => void flush(), delayMs)
    },
    flush,
  }
}
