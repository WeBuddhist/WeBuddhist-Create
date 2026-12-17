"use client"

import { useMemo } from "react"
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

import type { StorybookResponse } from "@/app/api/storybooks/[bookId]/route"
import type { StorybookView } from "@/lib/storybooks"
import type { MediaView } from "@/lib/media-rules"
import type { Book } from "@/lib/storybook/rules"

const POLL_MS = 3_000
/** The links to the pictures are good for an hour; a page left open asks for new ones before that. */
const LINKS_MS = 45 * 60_000

const keyOf = (id: string) => ["storybook", id]

async function fetchStorybook(id: string, signal?: AbortSignal): Promise<StorybookResponse> {
  const response = await fetch(`/api/storybooks/${id}`, { signal, cache: "no-store" })
  if (!response.ok) throw new Error(`Could not read the storybook (${response.status})`)
  return response.json()
}

/* The newest of two copies: the book of the higher revision, with the
   pictures and the drawing of the one read last. The page's own copy can
   be the older one, where the browser kept the page from before an edit. */
export function newest(page: StorybookView, held: StorybookView | undefined): StorybookView {
  if (!held) return page
  const read = held.signedAt > page.signedAt ? held : page
  const { book, revision } = held.revision > page.revision ? held : page
  return { ...read, book, revision }
}

/** A storybook as the server rendered it, kept current while a cover is being drawn, with links that do not run out. */
export function useStorybook(initial: StorybookView): StorybookView {
  const query = useQuery({
    queryKey: keyOf(initial.id),
    queryFn: ({ signal }) => fetchStorybook(initial.id, signal),
    initialData: { storybook: initial },
    initialDataUpdatedAt: Date.parse(initial.signedAt),
    staleTime: LINKS_MS,
    refetchInterval: (current) => (current.state.data?.storybook.coverStatus === "drawing" ? POLL_MS : LINKS_MS),
    refetchOnWindowFocus: true,
  })
  return newest(initial, query.data.storybook)
}

/** Keeps a saved copy for the other pages of the storybook in this tab. */
export async function holdSaved(client: QueryClient, id: string, book: Book, revision: number) {
  // An answer on its way was read before this save.
  await client.cancelQueries({ queryKey: keyOf(id) })
  client.setQueryData<StorybookResponse>(keyOf(id), (held) => held && { storybook: { ...held.storybook, book, revision } })
}

/** Asks after a cover being drawn until it is there, and gives the storybook with it. */
export function useCoverWait(id: string) {
  const client = useQueryClient()
  return async () => {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS))
      const answer = await fetchStorybook(id).catch(() => null)
      if (!answer || answer.storybook.coverStatus === "drawing") continue
      client.setQueryData<StorybookResponse>(keyOf(id), (held) => ({
        storybook: held ? newest(answer.storybook, held.storybook) : answer.storybook,
      }))
      return answer.storybook
    }
  }
}

/** The pictures by their ids. */
export function usePictures(pictures: MediaView[]): (id: string | null) => MediaView | null {
  return useMemo(() => {
    const byId = new Map(pictures.map((picture) => [picture.id, picture]))
    return (id) => (id ? (byId.get(id) ?? null) : null)
  }, [pictures])
}
