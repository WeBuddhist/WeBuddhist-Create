import { describe, expect, it } from "vitest"

import { isOver, isRunning, openTurn, readLines, takeLine, type Turn } from "@/components/script/use-generate"
import type { Brief, Review } from "@/lib/script/rules"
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
    stage: "brief",
    prompt: "On anger",
    durationSeconds: 60,
    phase: "starting",
    id: null,
    text: "",
    searches: [],
    brief: null,
    review: null,
    message: null,
  }
  const after = (lines: GenerateLine[], from = asked) => lines.reduce(takeLine, from)

  const cost = { requests: 1, ms: 12 }
  const matched: GenerateLine = { type: "matched", queries: [{ query: "anger", hits: 9 }], ...cost }
  const chosen: GenerateLine = { type: "chosen", passages: 4, texts: 2, ...cost }
  const found = (passages: number): GenerateLine => ({ type: "found", passages, read: [], ...cost })

  it("keeps each search with its stages as they end, in order", () => {
    const turn = after([
      { type: "started", id: "s1" },
      { type: "searching", queries: ["anger"] },
      matched,
      chosen,
      found(4),
      { type: "searching", queries: ["hatred", "ill will"] },
      matched,
    ])
    expect(turn.id).toBe("s1")
    expect(turn.phase).toBe("searching")
    expect(turn.searches).toEqual([
      { queries: ["anger"], matched, chosen, found: found(4), unanswered: false },
      { queries: ["hatred", "ill will"], matched, chosen: null, found: null, unanswered: false },
    ])
    expect(turn.searches.map(isOver)).toEqual([true, false])
    expect(isRunning(turn)).toBe(true)
  })

  it("ends a search the library did not answer where it was", () => {
    const [search] = after([{ type: "searching", queries: ["anger"] }, matched, { type: "unanswered" }]).searches
    expect(search).toEqual({ queries: ["anger"], matched, chosen: null, found: null, unanswered: true })
    expect(isOver(search)).toBe(true)
  })

  it("drops what was written before a search: it was not the script", () => {
    const turn = after([
      { type: "text", delta: "Let me look that up." },
      { type: "searching", queries: ["anger"] },
      found(0),
      { type: "text", delta: "Anger " },
      { type: "text", delta: "burns." },
    ])
    expect(turn.phase).toBe("writing")
    expect(turn.text).toBe("Anger burns.")
  })

  it("keeps a stage that came with no search before it", () => {
    expect(after([found(2)]).searches).toEqual([{ queries: [], matched: null, chosen: null, found: found(2), unanswered: false }])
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

  const brief: Brief = {
    meaning: "A fox learns that a kept promise is worth more than a quick meal.",
    character: "A young fox who wants to be trusted.",
    setting: "A farm at the edge of a forest.",
    beats: {
      hook: "A henhouse at night.",
      conflict: "Hunger.",
      journey: "Two nights.",
      turningPoint: "Fallen apples.",
      transformation: "It shares.",
      lesson: "Giving feeds.",
    },
    teaching: "Generosity.",
  }
  const review: Review = { understood: "A fox waits and is fed.", verdict: "pass", notes: [] }

  it("keeps the plan when it arrives, and the review while and after the script is read", () => {
    const planned = after([
      { type: "started", id: "s1" },
      { type: "brief", brief },
      { type: "done", id: "s1" },
    ])
    expect(planned).toMatchObject({ phase: "done", brief, review: null })

    const reading = after([{ type: "started", id: "s1" }, { type: "reviewing" }], { ...asked, stage: "review", prompt: "", id: "s1" })
    expect(reading.phase).toBe("reviewing")
    expect(isRunning(reading)).toBe(true)
    const read = takeLine(reading, { type: "review", review })
    expect(read).toMatchObject({ phase: "reviewing", review })
    expect(takeLine(read, { type: "done", id: "s1" })).toMatchObject({ phase: "done", review })
  })

  it("opens a turn for each stage with what the page knows of it", () => {
    expect(openTurn("turn-1", { stage: "brief", prompt: "On anger", durationSeconds: 60 }, 60)).toEqual(asked)
    expect(openTurn("turn-2", { stage: "script", id: "s1", brief }, 60)).toMatchObject({ stage: "script", id: "s1", brief, prompt: "" })
    expect(openTurn("turn-4", { stage: "review", id: "s1" }, 60)).toMatchObject({
      stage: "review",
      id: "s1",
      brief: null,
      prompt: "",
      review: null,
    })
    expect(openTurn("turn-3", { stage: "revise", id: "s1", notes: "Shorter." }, 60)).toMatchObject({
      stage: "revise",
      id: "s1",
      prompt: "Shorter.",
      brief: null,
    })
  })
})
