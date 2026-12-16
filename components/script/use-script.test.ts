import { afterEach, describe, expect, it, vi } from "vitest"

// React Query takes a process with no `window` for a server, and a server
// never asks again on an interval. This test is about the asking, so it
// is run as the browser would run it. Before the imports, as they are.
vi.hoisted(() => {
  Object.assign(globalThis, { window: globalThis })
})

import { QueryClient, QueryObserver } from "@tanstack/react-query"

import { newer, pending, POLL_MS, scriptQuery } from "@/components/script/use-script"
import type { FrameView } from "@/lib/frames"
import type { ScriptView } from "@/lib/scripts"

/* The asking after a script while something is drawn, run through React
   Query's own observer (what useQuery is built on) against a server that
   answers from whatever the test says the script is now. */

const frame = (id: string, sceneIndex: number, status: FrameView["status"]): FrameView => ({
  id,
  sceneIndex,
  cue: "",
  prompt: null,
  status,
  errorMessage: null,
  picture: null,
  stale: false,
  createdAt: "2026-12-16T06:00:00.000Z",
})

const script = (frames: FrameView[], over: Partial<ScriptView> = {}): ScriptView => ({
  id: "05f37101-35fe-4e83-93a5-de92a5b35b47",
  title: "The tree in the courtyard",
  body: "One.\n\nTwo.\n\nThree.",
  language: "en",
  durationSeconds: 60,
  status: "ready",
  errorMessage: null,
  sources: [],
  brief: null,
  review: null,
  revisedFromId: null,
  revisedIntoIds: [],
  look: { style: "watercolour", palette: "soft", format: "16:9", approvedAt: "2026-12-16T05:00:00.000Z", drawn: false, characters: [] },
  frames,
  audio: [],
  voice: "Kore",
  tags: [],
  shared: false,
  authorName: "Tenzin",
  mine: true,
  prompt: null,
  createdAt: "2026-12-16T05:00:00.000Z",
  updatedAt: "2026-12-16T05:00:00.000Z",
  ...over,
})

/** An observer on the script as the page was given it, and the server's current answer, which the test changes. */
function watching(initial: ScriptView) {
  const server = { script: initial }
  // The hook asks by a path on its own site; the shared stub (tests/http.ts) wants a whole address.
  const seen: string[] = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      seen.push(String(input))
      return Response.json({ script: server.script })
    }),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const observer = new QueryObserver(client, scriptQuery(initial))
  const stop = observer.subscribe(() => {})
  return { server, seen, observer, stop }
}

const flush = () => vi.advanceTimersByTimeAsync(0)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("asking after the frames", () => {
  it("asks every few seconds while a frame is drawn, and stops once it is", async () => {
    vi.useFakeTimers()
    const drawing = script([frame("f1", 1, "drawing")])
    const { server, seen, observer, stop } = watching(drawing)
    await flush()
    expect(seen).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(seen).toHaveLength(2)

    server.script = script([frame("f1", 1, "drawn")])
    await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(seen).toHaveLength(3)
    expect(newer(drawing, observer.getCurrentResult().data?.script).frames[0]?.status).toBe("drawn")

    await vi.advanceTimersByTimeAsync(POLL_MS * 3)
    expect(seen).toHaveLength(3)
    stop()
  })

  it("asks again, at once, when the page is given a copy with more frames being drawn", async () => {
    vi.useFakeTimers()
    // Scene 1 was drawn on this page: its answer is held, and the asking has stopped.
    const first = script([frame("f1", 1, "drawing")])
    const { server, seen, observer, stop } = watching(first)
    server.script = script([frame("f1", 1, "drawn")])
    await flush()
    await vi.advanceTimersByTimeAsync(POLL_MS)
    const asked = seen.length

    // Then the creator draws the missing scenes, and the page is rendered again with them.
    const more = [frame("f3", 3, "drawing"), frame("f2", 2, "drawing"), frame("f1", 1, "drawn")]
    const second = script(more)
    server.script = second
    observer.setOptions(scriptQuery(second))
    await flush()
    expect(seen.length).toBeGreaterThan(asked)

    server.script = script([frame("f3", 3, "drawn"), frame("f2", 2, "drawing"), frame("f1", 1, "drawn")])
    await vi.advanceTimersByTimeAsync(POLL_MS)
    const live = observer.getCurrentResult().data?.script
    expect(newer(second, live).frames.map((f) => f.status)).toEqual(["drawn", "drawing", "drawn"])
    stop()
  })

  it("names what is in progress, so a copy with the same frames is the same question", () => {
    const one = script([frame("f1", 1, "drawing")])
    expect(pending(one)).toEqual(["frame:f1"])
    expect(pending(script([frame("f1", 1, "drawn")]))).toEqual([])
    expect(pending(script([frame("f1", 1, "drawing")]))).toEqual(pending(one))
    expect(pending(script([], { status: "generating" }))).toEqual(["run"])
  })
})

describe("which copy the page shows", () => {
  it("keeps the page's copy until the answer says a frame is done", () => {
    const page = script([frame("f1", 1, "drawing")])
    expect(newer(page, script([frame("f1", 1, "drawing")]))).toBe(page)
    const done = script([frame("f1", 1, "drawn")])
    expect(newer(page, done)).toBe(done)
    const failed = script([frame("f1", 1, "failed")])
    expect(newer(page, failed)).toBe(failed)
  })

  it("keeps the page's copy over an older answer that does not know the frames", () => {
    const page = script([frame("f2", 2, "drawing"), frame("f1", 1, "drawn")])
    const stale = script([frame("f1", 1, "drawn")])
    expect(newer(page, stale)).toBe(page)
    expect(newer(page, undefined)).toBe(page)
  })
})
