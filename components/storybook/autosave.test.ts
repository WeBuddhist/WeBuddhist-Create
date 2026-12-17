import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { autosave, type SaveState } from "./autosave"

/* Saving by itself, with a clock the test turns and a save that ends when
   the test says. */

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function setUp() {
  const states: SaveState[] = []
  const saves: { value: string; done: () => void; fail: (message: string) => void }[] = []
  const saver = autosave<string>({
    saved: "",
    delayMs: 800,
    onState: (state) => states.push(state),
    save: (value) => new Promise((resolve, reject) => saves.push({ value, done: resolve, fail: (message) => reject(new Error(message)) })),
  })
  return { saver, saves, last: () => states[states.length - 1], values: () => saves.map((save) => save.value) }
}

describe("saving by itself", () => {
  it("saves once a pause comes, and the newest copy only", async () => {
    const { saver, saves, last, values } = setUp()
    saver.changed("")
    expect(last()).toBeUndefined()
    saver.changed("a")
    await vi.advanceTimersByTimeAsync(500)
    saver.changed("ab")
    await vi.advanceTimersByTimeAsync(500)
    expect(values()).toEqual([])
    await vi.advanceTimersByTimeAsync(300)
    expect(values()).toEqual(["ab"])
    expect(last()).toEqual({ status: "saving" })
    saves[0].done()
    await vi.advanceTimersByTimeAsync(0)
    expect(last()).toEqual({ status: "saved" })
  })

  it("saves one at a time: what changed meanwhile is saved next", async () => {
    const { saver, saves, last, values } = setUp()
    saver.changed("a")
    await vi.advanceTimersByTimeAsync(800)
    saver.changed("ab")
    saver.changed("abc")
    await vi.advanceTimersByTimeAsync(5_000)
    expect(values()).toEqual(["a"])
    saves[0].done()
    await vi.advanceTimersByTimeAsync(0)
    expect(values()).toEqual(["a", "abc"])
    saves[1].done()
    await vi.advanceTimersByTimeAsync(0)
    expect(last()).toEqual({ status: "saved" })
  })

  it("keeps what did not get through, and saves it when asked", async () => {
    const { saver, saves, last, values } = setUp()
    saver.changed("a")
    const flushed = saver.flush()
    saves[0].fail("No connection.")
    expect(await flushed).toBe(false)
    expect(last()).toEqual({ status: "failed", message: "No connection." })
    const again = saver.flush()
    saves[1].done()
    expect(await again).toBe(true)
    expect(values()).toEqual(["a", "a"])
  })

  it("has nothing to do when nothing changed", async () => {
    const { saver, values } = setUp()
    expect(await saver.flush()).toBe(true)
    expect(values()).toEqual([])
  })
})
