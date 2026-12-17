import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { rolling } from "./rolling"

/* Jobs that end when the test says so, to see which are going on. */
function held() {
  const begun: number[] = []
  const ends = new Map<number, { end: () => void; fail: (error: Error) => void }>()
  const work = (job: number) => {
    begun.push(job)
    return new Promise<void>((end, fail) => ends.set(job, { end, fail }))
  }
  return { begun, work, end: (job: number) => ends.get(job)!.end(), fail: (job: number) => ends.get(job)!.fail(new Error("no")) }
}
const settle = () => vi.advanceTimersByTimeAsync(0)
const quiet = { everyMs: 60_000, stillWaiting: async () => {} }

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("rolling", () => {
  it("begins as many as the limit, and the next as soon as any one ends", async () => {
    const { begun, work, end } = held()
    const run = rolling([1, 2, 3, 4, 5], work, { limit: 3, ...quiet })
    expect(begun).toEqual([1, 2, 3])
    end(2)
    await settle()
    expect(begun).toEqual([1, 2, 3, 4])
    end(4)
    await settle()
    expect(begun).toEqual([1, 2, 3, 4, 5])
    for (const job of [1, 3, 5]) end(job)
    await run
    expect(vi.getTimerCount()).toBe(0)
  })

  it("goes on past a job that throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { begun, work, end, fail } = held()
    const run = rolling([1, 2], work, { limit: 1, ...quiet })
    fail(1)
    await settle()
    expect(begun).toEqual([1, 2])
    end(2)
    await run
  })

  it("speaks up for the jobs still waiting, and no others, until none are", async () => {
    const { work, end } = held()
    const stillWaiting = vi.fn(async () => {})
    const run = rolling([1, 2, 3], work, { limit: 1, everyMs: 1_000, stillWaiting })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(stillWaiting).toHaveBeenLastCalledWith([2, 3])
    end(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(stillWaiting).toHaveBeenLastCalledWith([3])
    end(2)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(stillWaiting).toHaveBeenCalledTimes(2)
    end(3)
    await run
  })

  it("does nothing with nothing to do", async () => {
    await rolling([], async () => {}, { limit: 3, ...quiet })
    expect(vi.getTimerCount()).toBe(0)
  })
})
