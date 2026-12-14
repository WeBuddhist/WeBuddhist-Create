import { describe, expect, it } from "vitest"

import { isRunning, readLines, takeLine, type Turn } from "@/components/script/use-generate"
import type { GenerateLine } from "@/app/api/scripts/generate/route"

/** An answer that arrives in these pieces, cut wherever the test says. */
function arriving(pieces: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const piece of pieces) controller.enqueue(piece)
      controller.close()
    },
  })
}

const bytes = (text: string) => new TextEncoder().encode(text)

async function read(pieces: Uint8Array[], last: (line: { n: number }) => boolean = () => false) {
  const seen: { n: number; text?: string }[] = []
  const ended = await readLines<{ n: number; text?: string }>(arriving(pieces), (line) => {
    seen.push(line)
    return last(line)
  })
  return { seen, ended }
}

describe("reading an answer that comes line by line", () => {
  it("gives each line once, wherever the network cut the answer", async () => {
    const whole = '{"n":1}\n{"n":2,"text":"two\\nlines"}\n{"n":3}\n'
    const { seen } = await read([bytes(whole.slice(0, 4)), bytes(whole.slice(4, 21)), bytes(whole.slice(21))])
    expect(seen).toEqual([{ n: 1 }, { n: 2, text: "two\nlines" }, { n: 3 }])
  })

  it("puts back together a letter that arrived in two pieces", async () => {
    const whole = bytes('{"n":1,"text":"བདེ་བ"}\n')
    // Each Tibetan letter is three bytes; this cuts one in the middle.
    const { seen } = await read([whole.slice(0, 16), whole.slice(16)])
    expect(seen).toEqual([{ n: 1, text: "བདེ་བ" }])
  })

  it("stops at the line that ends the answer, and says it was ended", async () => {
    const { seen, ended } = await read([bytes('{"n":1}\n{"n":2}\n{"n":3}\n')], (line) => line.n === 2)
    expect(seen).toEqual([{ n: 1 }, { n: 2 }])
    expect(ended).toBe(true)
  })

  it("says so when the answer ran out with no ending", async () => {
    const { seen, ended } = await read([bytes('{"n":1}\n\n{"n":2}')])
    // A last line with no line break after it is still a line.
    expect(seen).toEqual([{ n: 1 }, { n: 2 }])
    expect(ended).toBe(false)
  })
})

describe("a turn, line by line", () => {
  const asked: Turn = {
    key: "turn-1",
    prompt: "On anger",
    durationSeconds: 60,
    phase: "starting",
    id: null,
    text: "",
    searches: [],
    message: null,
  }
  const after = (lines: GenerateLine[], from = asked) => lines.reduce(takeLine, from)

  it("keeps each search with what it found, in order", () => {
    const turn = after([
      { type: "started", id: "s1" },
      { type: "searching", queries: ["anger"] },
      { type: "found", passages: 4 },
      { type: "searching", queries: ["hatred", "ill will"] },
    ])
    expect(turn.id).toBe("s1")
    expect(turn.phase).toBe("searching")
    expect(turn.searches).toEqual([
      { queries: ["anger"], passages: 4 },
      { queries: ["hatred", "ill will"], passages: null },
    ])
    expect(isRunning(turn)).toBe(true)
  })

  it("drops what was written before a search: it was not the script", () => {
    const turn = after([
      { type: "text", delta: "Let me look that up." },
      { type: "searching", queries: ["anger"] },
      { type: "found", passages: 0 },
      { type: "text", delta: "Anger " },
      { type: "text", delta: "burns." },
    ])
    expect(turn.phase).toBe("writing")
    expect(turn.text).toBe("Anger burns.")
  })

  it("keeps a count that came with no search before it", () => {
    expect(after([{ type: "found", passages: 2 }]).searches).toEqual([{ queries: [], passages: 2 }])
  })

  it("ends done or failed, and is then no longer running", () => {
    const done = after([
      { type: "started", id: "s1" },
      { type: "text", delta: "Words." },
      { type: "done", id: "s1" },
    ])
    expect(done.phase).toBe("done")
    expect(done.text).toBe("Words.")
    expect(isRunning(done)).toBe(false)
    const failed = after([
      { type: "started", id: "s1" },
      { type: "failed", id: "s1", message: "The model stopped answering." },
    ])
    expect(failed).toMatchObject({ phase: "failed", id: "s1", message: "The model stopped answering." })
    expect(isRunning(failed)).toBe(false)
  })
})
