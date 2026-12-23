/* Words for something the page is told about by data: a network by its id,
   an issue or a problem by its code. The message files are checked against
   the keys the code names, and a key built from data cannot be checked, so
   it is asked for here, where the answer to "is there such a message?" is
   allowed to be no. Then the words the data came with are used: the
   English in lib/publish, which is what every reader saw before the
   studio spoke anything else. */

type Values = Record<string, string | number>
type Loose = { (key: string, values?: Values): string; has(key: string): boolean }

/** The message at `key` (within the translator's own namespace) if there is one, else `fallback`. */
export function messageOr(t: { has(key: never): boolean }, key: string, fallback: string, values?: Values): string {
  const loose = t as unknown as Loose
  return loose.has(key) ? loose(key, values) : fallback
}
