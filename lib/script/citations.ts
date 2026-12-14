import "server-only"

import { sourceLink, type Passage } from "@/lib/library/search"
import { citedKeys, keepMarkers, type ScriptSource } from "@/lib/script/rules"

/* The check between what the model wrote and what the library gave it.

   The model marks each use of a passage with the passage's key, `[[p3]]`.
   A mark is only as good as the passage behind it, so a mark that names
   nothing the library returned in this run is taken out, and what is left
   is saved with the passages themselves: their words, title, number and,
   where the library has one, a link to where the edition came from. The
   script keeps that copy, so its sources read the same later whatever
   happens to the library.

   What this does not do is judge the sentence in front of a mark. Whether
   a quotation matches its passage word for word is shown to the creator
   beside each source (quoteCheck in lib/script/rules.ts), who can read
   both. */

/** "[[p1, p2]]" and "[[p1][p2]]" are the same thing said less neatly. */
const together = /\[\[\s*(p\d+(?:\s*(?:,|\]\s*\[)\s*p\d+)+)\s*\]\]/g

export async function settleCitations(
  body: string,
  passages: ReadonlyMap<string, Passage>,
): Promise<{ body: string; sources: ScriptSource[] }> {
  const apart = body.replace(together, (_mark, keys: string) =>
    keys
      .split(/[^p\d]+/)
      .filter(Boolean)
      .map((key) => `[[${key}]]`)
      .join(""),
  )
  const settled = keepMarkers(apart, (key) => passages.has(key))

  const sources = await Promise.all(
    citedKeys(settled).map(async (key): Promise<ScriptSource> => {
      const passage = passages.get(key)!
      return {
        key,
        title: passage.title,
        reference: passage.reference,
        text: passage.text,
        url: await sourceLink(passage.editionId),
        textId: passage.textId,
        editionId: passage.editionId,
        segmentIds: passage.segmentIds,
      }
    }),
  )
  return { body: settled, sources }
}
