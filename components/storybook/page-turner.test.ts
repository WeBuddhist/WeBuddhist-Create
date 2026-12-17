import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { Narrator, quietMs } from "@/components/storybook/narrator"
import { acrossAt, anglesOf, kindOf, PageTurner, progressAt } from "@/components/storybook/page-turner"

/* Turning the pages and reading them aloud, against a clock and a player of the test's own. */

let frames: Map<number, (now: number) => void>
let now: number
let count: number
beforeEach(() => {
  vi.useFakeTimers()
  frames = new Map()
  now = 0
  count = 0
  vi.stubGlobal("performance", { now: () => now })
  vi.stubGlobal("requestAnimationFrame", (call: (now: number) => void) => {
    frames.set(++count, call)
    return count
  })
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
/** Lets `ms` go by, a frame at a time. */
const pass = (ms: number) => {
  for (let gone = 0; gone < ms; gone += 16) {
    now += 16
    const due = [...frames.values()]
    frames.clear()
    for (const call of due) call(now)
  }
}

const turnerOf = (last = 5) => {
  const turner = new PageTurner(last)
  const seen: number[] = []
  turner.attach((progress) => seen.push(progress))
  return { turner, seen }
}

describe("the paper", () => {
  it("lies flat at both ends, and never goes through the book", () => {
    for (const angle of anglesOf("leaf", 0, 0, 10)) expect(angle).toBeCloseTo(0)
    for (const angle of anglesOf("leaf", 1, 0, 10)) expect(angle).toBeCloseTo(Math.PI)
    for (const flex of [-6, 0, 6])
      for (let progress = 0; progress <= 1; progress += 0.05)
        for (const angle of anglesOf("leaf", progress, flex, 10)) {
          expect(angle).toBeGreaterThanOrEqual(0)
          expect(angle).toBeLessThanOrEqual(Math.PI)
        }
  })

  it("comes up at its free edge first and lands there last, and a board does not bend", () => {
    const rising = anglesOf("leaf", 0.2, 0, 10)
    const falling = anglesOf("leaf", 0.8, 0, 10)
    expect(rising[9]).toBeGreaterThan(rising[0])
    expect(falling[9]).toBeLessThan(falling[0])
    for (const kind of ["board", "lid"] as const) expect(new Set(anglesOf(kind, 0.4, 3, 4)).size).toBe(1)
  })

  it("is upright when the pointer is over the spine", () => {
    expect(progressAt("leaf", 1)).toBe(0)
    expect(progressAt("leaf", 0)).toBeCloseTo(0.5)
    expect(progressAt("leaf", -1)).toBe(1)
  })

  it("is stiff at both covers of an open book, and one page at a time has a lid alone", () => {
    expect([0, 1, 2, 3].map((low) => kindOf(low, 4, false))).toEqual(["board", "leaf", "leaf", "board"])
    expect([0, 1, 2, 3].map((low) => kindOf(low, 4, true))).toEqual(["lid", "sheet", "sheet", "sheet"])
  })

  it("stays under the pointer while the book moves aside for its cover", () => {
    // Held at the cover's edge, half of it is the way the book moves; held nearer the spine, it is more of it.
    for (const slide of [0, 0.5, 1.4])
      for (const progress of [0.1, 0.35, 0.6, 0.9])
        expect(progressAt("board", acrossAt("board", progress, slide), slide)).toBeCloseTo(progress, 3)
    expect(progressAt("board", 1.2, 0.5)).toBeCloseTo(0, 3)
    expect(progressAt("board", -2, 0.5)).toBeCloseTo(1, 3)
  })
})

describe("turning", () => {
  it("goes over without a step back, and lands", () => {
    const { turner, seen } = turnerOf()
    turner.goTo(1)
    expect(turner.read()).toEqual({ place: 0, wanted: 1, low: 0 })
    pass(2_000)
    expect(turner.read()).toEqual({ place: 1, wanted: 1, low: null })
    expect(seen.every((progress, index) => index === 0 || progress >= seen[index - 1])).toBe(true)
  })

  it("comes back from where it is when changed its mind about", () => {
    const { turner, seen } = turnerOf()
    turner.goTo(1)
    pass(300)
    const at = seen[seen.length - 1]
    turner.goTo(0)
    pass(16)
    expect(Math.abs(seen[seen.length - 1] - at)).toBeLessThan(0.08)
    pass(2_000)
    expect(turner.read()).toEqual({ place: 0, wanted: 0, low: null })
  })

  it("turns every page between, and stops at the ends", () => {
    const { turner } = turnerOf(3)
    const places = new Set<number>()
    turner.subscribe(() => places.add(turner.read().place))
    turner.goTo(9)
    pass(4_000)
    expect([...places]).toEqual([0, 1, 2, 3])
    expect(turner.take(1)).toBeNull()
  })

  it("follows a hand, and falls to the side it was thrown", () => {
    const { turner } = turnerOf()
    expect(turner.take(1)).toBe(0)
    turner.drag(0.3)
    pass(500)
    expect(turner.read().low).toBe(0)
    turner.release(0)
    pass(2_000)
    expect(turner.read().place).toBe(0)
    turner.take(1)
    turner.drag(0.3)
    turner.release(3)
    pass(2_000)
    expect(turner.read().place).toBe(1)
  })

  it("only changes the page for someone who asked for less motion", () => {
    const { turner } = turnerOf()
    turner.configure({ last: 5, calm: true })
    turner.goTo(2)
    expect(turner.read()).toEqual({ place: 2, wanted: 2, low: null })
  })
})

/** As much of an <audio> as the narrator uses. */
class Player extends EventTarget {
  src = ""
  paused = true
  ended = false
  play = vi.fn(() => {
    this.paused = false
    return Promise.resolve()
  })
  pause = vi.fn(() => {
    this.paused = true
  })
  load = vi.fn(() => {
    this.ended = false
  })
  removeAttribute = () => {
    this.src = ""
  }
  finish() {
    this.paused = true
    this.ended = true
    this.dispatchEvent(new Event("ended"))
  }
}

describe("reading aloud", () => {
  const start = (last = 3) => {
    const { turner } = turnerOf(last)
    const narrator = new Narrator(turner)
    const player = new Player()
    // The last place is the closed book, which has none.
    narrator.configure({ last, soundOf: (place) => (place > 0 && place < last ? `${place}.wav` : null), wordsAt: () => "a few words" })
    narrator.attach(player as unknown as HTMLAudioElement)
    return { turner, narrator, player }
  }

  it("asks for a page's sound as it is turned to, and begins once it lies open", () => {
    const { turner, player } = start()
    turner.goTo(1)
    expect(player.src).toBe("1.wav")
    expect(player.load).toHaveBeenCalled()
    expect(player.play).not.toHaveBeenCalled()
    pass(2_000)
    expect(player.play).toHaveBeenCalledOnce()
  })

  it("falls silent when a page is lifted, and goes on when it is put back", () => {
    const { turner, player } = start()
    turner.goTo(1)
    pass(2_000)
    turner.take(1)
    expect(player.paused).toBe(true)
    turner.release(0)
    pass(2_000)
    expect(player.paused).toBe(false)
    expect(player.load).toHaveBeenCalledOnce()
  })

  it("reads the book to its end by itself", () => {
    const { turner, narrator, player } = start()
    narrator.play()
    pass(2_000)
    expect(turner.read().place).toBe(1)
    player.finish()
    vi.advanceTimersByTime(1_000)
    pass(2_000)
    expect(turner.read().place).toBe(2)
    expect(player.src).toBe("2.wav")
    player.finish()
    vi.advanceTimersByTime(1_000)
    pass(2_000)
    expect(turner.read().place).toBe(3)
    expect(narrator.read().playing).toBe(false)
  })

  it("opens the closed book at its first page to read it again", () => {
    const { turner, narrator, player } = start()
    turner.goTo(3)
    pass(4_000)
    narrator.play()
    pass(4_000)
    expect(turner.read().place).toBe(1)
    expect(player.src).toBe("1.wav")
    expect(player.paused).toBe(false)
    expect(narrator.read().playing).toBe(true)
  })

  it("stays on the page when it was only turned to", () => {
    const { turner, player } = start()
    turner.goTo(1)
    pass(2_000)
    player.finish()
    vi.advanceTimersByTime(10_000)
    pass(2_000)
    expect(turner.read().place).toBe(1)
  })

  it("is quiet with the voice off, and while paused", () => {
    const { turner, narrator, player } = start()
    narrator.setVoice(false)
    turner.goTo(1)
    pass(2_000)
    expect(player.play).not.toHaveBeenCalled()
    narrator.play()
    expect(narrator.read()).toMatchObject({ voice: true, playing: true })
    expect(player.paused).toBe(false)
    narrator.pause()
    expect(player.paused).toBe(true)
  })

  it("leaves a page without a voice open long enough to be read", () => {
    expect(quietMs("")).toBe(3_000)
    expect(quietMs("word ".repeat(20))).toBe(7_000)
  })
})
