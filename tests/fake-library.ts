import { json, stubFetch, type Seen } from "./http"

/* The WeBuddhist library, held in memory, for tests of what reads it. A search answers with the hits listed for its
   query (none when it is not listed); a number in place of an answer is the
   HTTP status the library fails with. A segment nobody described has one
   line of words named after it. */
export type Hit = { text_id: string; edition_id: string; segment_ids: string[]; context: string; score: number }
export type Shelf = {
  searches?: Record<string, Hit[] | number>
  texts?: Record<string, { title: Record<string, string>; language: string } | number>
  segments?: Record<string, { lines: string[]; reference?: string } | number>
  /** Where an edition was taken from. An edition nobody described is not found. */
  editions?: Record<string, string | null>
}

export const hit = (textId: string, segmentIds: string[], score = 1, context = ""): Hit => ({
  text_id: textId,
  edition_id: `edition-of-${textId}`,
  segment_ids: segmentIds,
  context,
  score,
})

export const english = (title: string) => ({ title: { en: title }, language: "en" })

export function library(shelf: Shelf): Seen[] {
  const failed = (status: number) => json({ title: "Error", status }, { status })
  return stubFetch([
    [
      "https://library-prod.webuddhist.com/",
      ({ url }) => {
        const [, , kind, id, part] = url.pathname.split("/")
        if (kind === "content-search") {
          const found = shelf.searches?.[url.searchParams.get("query")!] ?? []
          return typeof found === "number" ? failed(found) : json(found)
        }
        if (kind === "texts") {
          const text = shelf.texts?.[id] ?? 404
          return typeof text === "number" ? failed(text) : json({ id, ...text })
        }
        if (kind === "segments") {
          const segment = shelf.segments?.[id] ?? { lines: [`words of ${id}`] }
          if (typeof segment === "number") return failed(segment)
          if (part === "content") return json(segment.lines.join(""))
          // Lines are counted from somewhere in the middle of an edition, as the library's are.
          let at = 5_000
          const lines = segment.lines.map((line) => ({ start: at, end: (at += Array.from(line).length) }))
          return json({ id, reference: segment.reference ?? null, lines })
        }
        if (kind === "editions") return id in (shelf.editions ?? {}) ? json({ id, source: shelf.editions![id] }) : failed(404)
        return failed(404)
      },
    ],
  ])
}
