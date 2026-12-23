"use client"

import { useCallback, useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { saveStorybookAction } from "@/app/[locale]/studio/script/storybooks/actions"
import { autosave, type SaveState } from "@/components/storybook/autosave"
import { holdSaved } from "@/components/storybook/use-storybook"
import type { StorybookView } from "@/lib/storybooks"
import type { Book } from "@/lib/storybook/rules"

const SAVE_AFTER_MS = 800
const MAX_STEPS = 100

/** `field` names what a change is to: changes to one field in a row are one step back. */
type History = { book: Book; past: Book[]; field: string | null }

export function changed(history: History, change: (book: Book) => Book, field: string | null): History {
  const book = change(history.book)
  if (book === history.book) return history
  const sameField = field !== null && field === history.field
  return { book, past: sameField ? history.past : [...history.past, history.book].slice(-MAX_STEPS), field }
}

export function undone(history: History): History {
  const book = history.past[history.past.length - 1]
  return book ? { book, past: history.past.slice(0, -1), field: null } : history
}

/* The book being edited: its newest copy, the steps back, and where its
   saving stands. Every change is saved a moment after it is made
   (autosave.ts), and whatever is left when the page is left. */
export function useBookEditor(initial: StorybookView) {
  const client = useQueryClient()
  const [history, setHistory] = useState<History>({ book: initial.book, past: [], field: null })
  const [saving, setSaving] = useState<SaveState>({ status: "saved" })
  const [saver] = useState(() => {
    let revision = initial.revision
    return autosave<Book>({
      saved: initial.book,
      delayMs: SAVE_AFTER_MS,
      onState: setSaving,
      save: async (book) => {
        const result = await saveStorybookAction(initial.id, revision, book)
        if (!result.ok) throw new Error(result.message)
        revision = result.revision
        await holdSaved(client, initial.id, book, revision)
      },
    })
  })

  const { book } = history
  useEffect(() => saver.changed(book), [book, saver])

  useEffect(
    () => () => {
      void saver.flush()
    },
    [saver],
  )
  const unsaved = saving.status !== "saved"
  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [unsaved])

  return {
    book,
    saving,
    change: useCallback(
      (change: (book: Book) => Book, field: string | null = null) => setHistory((now) => changed(now, change, field)),
      [],
    ),
    undo: useCallback(() => setHistory(undone), []),
    canUndo: history.past.length > 0,
    flush: saver.flush,
  }
}
