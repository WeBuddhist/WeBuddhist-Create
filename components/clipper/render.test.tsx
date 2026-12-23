import type { ReactNode } from "react"
import { renderToString } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import { BringVideo } from "@/components/clipper/bring-video"
import { DeskLoading, SourceDesk } from "@/components/clipper/source-desk"
import { SourceList } from "@/components/clipper/source-list"
import { Transcript } from "@/components/clipper/transcript"
import { sentences, type ClipView, type SourceView, type Word } from "@/lib/clipper/rules"

/* A smoke test: each of the Clipper's screens renders to HTML from
   plausible data without throwing, and says what it should. It does not
   click anything. The actions are server code and the router is the
   app's, so both are stood in for. */

vi.mock("@/app/[locale]/studio/clipper/actions", () => ({
  moveClipEdgeAction: vi.fn(),
  addClipAction: vi.fn(),
  renameClipAction: vi.fn(),
  removeClipAction: vi.fn(),
  renameSourceAction: vi.fn(),
  deleteSourceAction: vi.fn(),
  shapeClipAction: vi.fn(),
  captionClipAction: vi.fn(),
  postClipAction: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const clip = (over: Partial<ClipView>): ClipView => ({
  id: "c1",
  startMs: 61_000,
  endMs: 124_000,
  title: "Patience is not waiting",
  reason: "A whole thought with a story and its point, and it needs nothing before it.",
  origin: "proposed",
  edited: false,
  status: "proposed",
  shape: "upright-crop",
  focus: 50,
  spread: 0,
  captions: false,
  captionEdits: {},
  file: null,
  ...over,
})

const source = (over: Partial<SourceView>): SourceView => ({
  id: "0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10",
  title: "Patience talk",
  status: "ready",
  message: null,
  durationMs: 3_725_000,
  clipCount: 0,
  createdAt: "2026-12-22T09:00:00.000Z",
  note: "Anything on patience",
  longestSeconds: 90,
  language: "en",
  video: { state: "ready", url: "https://files.example/talk.mp4", width: 1920, height: 1080, bytes: 900_000_000, filename: "talk.mp4" },
  heard: true,
  retryable: false,
  clips: [],
  ...over,
})

/** The HTML, without the comments React puts between adjacent pieces of text. */
function render(node: ReactNode, client = new QueryClient()) {
  return renderToString(<QueryClientProvider client={client}>{node}</QueryClientProvider>).replaceAll("<!-- -->", "")
}

/** The steps a video goes through, each with how it stands, as a screen reader hears them. */
const stood = (html: string) =>
  [...html.matchAll(/<span class="min-w-0">([^<]*)<span class="sr-only">([^<]*)<\/span>/g)].map((step) => step[1] + step[2])

describe("the Clipper's screens render", () => {
  it("front page: where a video is brought, and what it will take; the questions wait for a file", () => {
    const html = render(<BringVideo ready />)
    expect(html).toContain("Drop a long video here")
    expect(html).toContain("Choose a video")
    expect(html).toContain("MP4 or MOV, up to 75 minutes and 4 GB")
    expect(html).not.toContain("What should the clips be about?")
    expect(html).not.toContain("Bring this video")
    expect(html).not.toContain("not set up")
  })

  it("front page on a deployment that cannot listen: says so and takes nothing", () => {
    const html = render(<BringVideo ready={false} />)
    expect(html).toContain("The Clipper is not set up on this deployment.")
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[\s\S]*?Choose a video/)
  })

  it("the list: each video's title, where it stands and how long it runs", () => {
    const html = render(
      <SourceList
        sources={[
          source({ clipCount: 4 }),
          source({ id: "b", title: "Evening teaching", status: "listening", durationMs: null }),
          source({ id: "c", title: "Broken file", status: "failed" }),
        ]}
      />,
    )
    expect(html).toContain('href="/studio/clipper/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10"')
    expect(html).toContain("4 clips")
    expect(html).toContain("1:02:05")
    expect(html).toContain("Being written down")
    expect(html).toContain("Not written down")
  })

  it("a video being written down: says so, and shows no desk yet", () => {
    const html = render(<SourceDesk initial={source({ status: "listening", heard: false, video: { state: "missing" } })} />)
    expect(html).toContain("The talk is being written down")
    // The three steps: the first is behind, the second is the one under way.
    expect(stood(html)).toEqual([
      "The talk is taken from the video (done)",
      "It is written down (now)",
      "Clips are proposed (still to come)",
    ])
    // Its upload never finished, and this tab is not sending it.
    expect(html).toContain("The video is not in the studio")
    expect(html).not.toContain("What was said")
    expect(html).not.toContain("<video")
  })

  it("a video that never finished arriving: says to bring it again", () => {
    const html = render(<SourceDesk initial={source({ status: "waiting", heard: false, video: { state: "missing" } })} />)
    expect(html).toContain("This video has not finished arriving")
    expect(html).not.toContain("The video is not in the studio")
  })

  it("a video that could not be written down: why, and a way to try again when there is one", () => {
    const failed = { status: "failed", heard: false, message: "The transcriber was busy. Try again in a few minutes." } as const
    const again = render(<SourceDesk initial={source({ ...failed, retryable: true })} />)
    expect(again).toContain("This video could not be written down")
    expect(again).toContain("The transcriber was busy.")
    expect(again).toContain("Try again")

    const gone = render(<SourceDesk initial={source({ ...failed, message: "No speech was heard in this video.", retryable: false })} />)
    expect(gone).toContain("No speech was heard in this video.")
    expect(gone).toContain("Delete it and bring the video again.")
  })

  it("the desk: the video, the clips with what can be done to each, and proposing again", () => {
    const clips = [clip({}), clip({ id: "c2", startMs: 300_000, endMs: 345_000, title: "My own", reason: "", origin: "own" })]
    const html = render(<SourceDesk initial={source({ clips, clipCount: 2 })} />)
    expect(html).toContain('<video src="https://files.example/talk.mp4"')
    expect(html).toContain("Patience is not waiting")
    expect(html).toContain("1:01 to 2:04")
    expect(html).toContain("1 min 3 sec")
    expect(html).toContain("needs nothing before it")
    expect(html).toContain('aria-label="Start of Patience is not waiting: one sentence earlier"')
    expect(html).toContain('aria-label="End of Patience is not waiting: one sentence later"')
    expect(html).toContain("Yours")
    expect(html).toContain("Mark your own clip")
    expect(html).toContain("Propose clips again")
    expect(html).toContain("1:02:05 long")
    // One clip is open to be worked on, the first; the other is a line to play and open.
    expect(html).toContain('aria-label="Close Patience is not waiting"')
    expect(html).toContain('aria-label="Open My own"')
    expect(html).toContain('aria-label="Play My own"')
    expect(html).not.toContain('aria-label="Start of My own: one sentence earlier"')
    expect(html.match(/Make the clip/g)).toHaveLength(1)
  })

  it("a closed clip says how it stands: made, or changed since it was made", () => {
    const file = { assetId: "f1", url: "https://files.example/clip.mp4", downloadUrl: null, bytes: 2_400_000, current: true }
    const clips = [
      clip({}),
      clip({ id: "c2", title: "Made one", status: "made", file }),
      clip({ id: "c3", title: "Stale one", status: "made", edited: true, file: { ...file, current: false } }),
      clip({ id: "c4", title: "Moved one", edited: true }),
    ]
    const html = render(<SourceDesk initial={source({ clips, clipCount: 4 })} />)
    expect(html).toMatch(/Made one[\s\S]*?>Made<\/span>[\s\S]*?Stale one/)
    expect(html).toMatch(/Stale one[\s\S]*?Changed since made[\s\S]*?Moved one/)
    expect(html).toMatch(/Moved one[\s\S]*?Changed by you/)
    // Said once: a clip changed since it was made does not also say it was changed.
    expect(html.match(/Changed by you/g)).toHaveLength(1)
  })

  it("clips being chosen for the first time: the same sheet, a step on, and no desk yet", () => {
    const html = render(<SourceDesk initial={source({ status: "choosing" })} />)
    expect(html).toContain("Clips are being chosen")
    expect(stood(html)).toEqual(["The talk is taken from the video (done)", "It is written down (done)", "Clips are proposed (now)"])
    // The desk comes once, whole, with the first clips: nothing is put on the page before them.
    expect(html).not.toContain("What was said")
    expect(html).not.toContain("Propose clips again")
  })

  it("a video's page before it is read: the desk's outline, with no words of its own", () => {
    const html = render(<DeskLoading />)
    expect(html).toContain('data-fill-screen="wide"')
    expect(html).not.toContain("Where this video stands")
    expect(html).not.toContain("What was said")
  })

  it("the desk when no clip stood out", () => {
    const none = render(<SourceDesk initial={source({ message: "Nothing in this talk stood out as a clip on its own." })} />)
    expect(none).toContain("No clips were proposed")
    expect(none).toContain("Nothing in this talk stood out")
  })

  it("the desk before the video is up: the clips can be read, and the player waits", () => {
    const html = render(
      <SourceDesk
        initial={source({ clips: [clip({})], video: { state: "uploading", assetId: "m", bytes: 900_000_000, filename: "talk.mp4" } })}
      />,
    )
    expect(html).toContain("The video is not up yet")
    expect(html).toContain("The video can be watched here once it is in the studio.")
    expect(html).toContain("Patience is not waiting")
    expect(html).toMatch(
      /<button[^>]*disabled[^>]*aria-label="Play Patience is not waiting"|aria-label="Play Patience is not waiting"[^>]*disabled/,
    )
  })

  it("a clip not yet made: its shapes, and that making it needs the video file", () => {
    const html = render(<SourceDesk initial={source({ clips: [clip({})] })} />)
    expect(html).toContain("Upright, cropped")
    expect(html).toContain("Upright, whole picture")
    expect(html).toContain("As filmed")
    expect(html).toContain('aria-label="Which part of the picture Patience is not waiting shows"')
    expect(html).toContain('aria-label="How much of the picture Patience is not waiting shows"')
    expect(html).toContain("If what matters does not fit, make it wider.")
    expect(html).not.toContain("blurred copy")
    expect(html).toContain("Make the clip")
    expect(html).toContain("You will be asked for talk.mp4.")
    expect(html).not.toContain("Post this clip")
  })

  it("captions: off until asked for; on, the words can be read a line at a time once what was said is there", () => {
    const off = render(<SourceDesk initial={source({ clips: [clip({})] })} />)
    expect(off).toContain("Write the words on the picture")
    expect(off).toContain('aria-checked="false"')
    expect(off).not.toContain("Check the words")
    expect(off).not.toContain("Play the clip to see them")

    // What was said, already read by this tab: one sentence inside the clip.
    const client = new QueryClient()
    const said = "Patience is not waiting.".split(" ").map((text, at) => ({ text, start: 62_000 + at * 400, end: 62_300 + at * 400 }))
    client.setQueryData(["clipper", source({}).id, "words"], { words: said })
    const on = render(
      <SourceDesk initial={source({ clips: [clip({ captions: true, captionEdits: { 0: "Patience isn't waiting." } })] })} />,
      client,
    )
    expect(on).toContain('aria-checked="true"')
    expect(on).toContain("Check the words (1 changed)")
    expect(on).toContain("Play the clip to see them")
  })

  it("a made clip: saved or posted; one changed since says so and can be made again", () => {
    const file = {
      assetId: "f1",
      url: "https://files.example/clip.mp4",
      downloadUrl: "https://files.example/clip.mp4?save",
      bytes: 2_400_000,
      current: true,
    }
    const made = render(<SourceDesk initial={source({ clips: [clip({ status: "made", shape: "wide", file })] })} />)
    expect(made).toContain("Made, 2.4 MB")
    expect(made).toContain('href="https://files.example/clip.mp4?save"')
    expect(made).toContain("Post this clip")
    expect(made).not.toContain("Make the clip")
    expect(made).not.toContain("Make it again")
    // No crop to place on a clip left as filmed.
    expect(made).not.toContain("Which part of the picture")
    expect(made).not.toContain("How much of the picture")

    // A widened window says what becomes of the room above and below it, and has nowhere to move once it is the whole width.
    const wider = render(<SourceDesk initial={source({ clips: [clip({ spread: 100 })] })} />)
    expect(wider).toContain("it sits on a blurred copy of itself, above and below.")
    const sliders = (html: string) => html.match(/<input[^>]*type="range"[^>]*>/g) ?? []
    expect(sliders(wider).map((slider) => / disabled=""/.test(slider))).toEqual([true, false])
    expect(
      sliders(render(<SourceDesk initial={source({ clips: [clip({ spread: 60 })] })} />)).map((slider) => / disabled=""/.test(slider)),
    ).toEqual([false, false])

    const changed = render(<SourceDesk initial={source({ clips: [clip({ status: "made", file: { ...file, current: false } })] })} />)
    expect(changed).toContain("The video was made before you changed this clip.")
    expect(changed).toContain("Make it again")
    expect(changed).toContain("Download")
  })
})

describe("what was said", () => {
  const word = (text: string, start: number): Word => ({ text, start, end: start + 400 })
  const words = [
    word("Patience", 0),
    word("is", 500),
    word("not", 1000),
    word("waiting.", 1500),
    word("It", 2500),
    word("is", 3000),
    word("how", 3500),
    word("we", 4000),
    word("wait.", 4500),
    word("Listen.", 70_000),
  ]
  const all = sentences(words)

  it("is read as sentences in paragraphs, each with its time", () => {
    const html = render(<Transcript all={all} clips={[]} current={null} following={false} marked={null} onPick={() => {}} />)
    expect(all).toHaveLength(3)
    expect(html).toContain("Patience is not waiting.")
    // The first two belong together; the third comes after a long pause.
    expect(html.match(/<p\b/g)).toHaveLength(2)
    expect(html).toContain("0:00")
    expect(html).toContain("1:10")
  })

  it("marks the sentence being spoken and the ones picked for a clip", () => {
    const html = render(<Transcript all={all} clips={[]} current={2} following marked={{ first: 2, last: 1 }} onPick={() => {}} />)
    expect(html.match(/aria-current="true"/g)).toHaveLength(1)
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2)
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1)
  })
})
