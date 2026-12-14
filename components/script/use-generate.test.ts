import { describe, expect, it } from "vitest"

import { readLines } from "@/components/script/use-generate"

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
