import { describe, expect, it, vi } from "vitest"

import { make, makings, putAway } from "@/lib/clipper/making"
import type { Made } from "@/lib/clipper/rules"

/* The line of clips being made, with the making and the sending stood in
   for: each making waits here until the test lets it finish or fail. */

type Held = { done: (clip: Blob) => void; fail: (error: unknown) => void; progress: (fraction: number) => void; signal: AbortSignal }
const held = vi.hoisted(() => ({ makes: [] as Held[] }))

vi.mock("@/app/[locale]/studio/clipper/actions", () => ({
  keepClipFileAction: vi.fn(async (clipId: string) => ({ ok: true, clip: { id: clipId } })),
}))
vi.mock("@/lib/clipper/bring", () => ({ localFile: () => new Blob(["the video"]) }))
vi.mock("@/lib/clipper/make", () => ({
  MakeError: class MakeError extends Error {},
  makeClip: (_file: Blob, _plan: unknown, progress: Held["progress"], signal: AbortSignal) =>
    new Promise<Blob>((done, fail) => held.makes.push({ done, fail, progress, signal })),
}))
vi.mock("@/lib/upload-client", () => ({
  UploadError: class UploadError extends Error {},
  measure: async () => ({ width: 1280, height: 720 }),
  api: vi.fn(async () => ({ assetId: "a1", upload: { type: "single", url: "https://files.example/put" } })),
  sendToPlan: vi.fn(async () => ({})),
}))

const from: Made = { startMs: 10_000, endMs: 40_000, shape: "upright-crop", focus: 50 }
const job = (clipId: string) => makings().find((making) => making.clipId === clipId)
const cancelled = () => new DOMException("Cancelled", "AbortError")

describe("making a clip", () => {
  it("is made, sent, and handed to the page", async () => {
    make("c1", "s1", from)
    expect(job("c1")?.phase).toBe("waiting")
    await vi.waitFor(() => expect(held.makes).toHaveLength(1))
    held.makes[0].progress(0.4)
    expect(job("c1")).toMatchObject({ phase: "making", progress: 0.4 })

    held.makes[0].done(new Blob(["the clip"]))
    await vi.waitFor(() => expect(job("c1")?.made).toEqual({ id: "c1" }))
    putAway("c1")
    expect(job("c1")).toBeUndefined()
  })

  it("stopped and asked for again: the stopped run neither writes on the new one nor takes its stop away", async () => {
    const before = held.makes.length
    make("c2", "s1", from)
    await vi.waitFor(() => expect(held.makes).toHaveLength(before + 1))
    const first = held.makes[before]

    putAway("c2")
    expect(first.signal.aborted).toBe(true)
    make("c2", "s1", from)
    // The stopped run is still winding down, and says so late.
    first.progress(0.9)
    expect(job("c2")).toMatchObject({ phase: "waiting", progress: 0 })

    first.fail(cancelled())
    await vi.waitFor(() => expect(held.makes).toHaveLength(before + 2))
    const second = held.makes[before + 1]
    expect(job("c2")?.phase).toBe("making")

    // The new run can still be stopped.
    putAway("c2")
    expect(second.signal.aborted).toBe(true)
    second.fail(cancelled())
  })

  it("a making that ends without having been stopped is said, not left looking busy", async () => {
    const before = held.makes.length
    make("c3", "s1", from)
    await vi.waitFor(() => expect(held.makes).toHaveLength(before + 1))
    held.makes[before].fail(cancelled())
    await vi.waitFor(() => expect(job("c3")?.error).toBe("The clip could not be made. Try again."))
    putAway("c3")
  })
})
