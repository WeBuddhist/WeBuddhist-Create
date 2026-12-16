import type { ComponentProps, ReactNode } from "react"
import { renderToString } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import { SceneSections, SceneSummary, SceneTimes } from "@/components/script/scenes"
import { ScriptChat, ScriptThread } from "@/components/script/script-chat"
import { ScriptList } from "@/components/script/script-list"
import { ScriptReader } from "@/components/script/script-reader"
import { ScriptText } from "@/components/script/script-text"
import { Sources } from "@/components/script/sources"
import type { Search, Turn } from "@/components/script/use-generate"
import type { FrameView } from "@/lib/frames"
import type { CharacterView, LookView, ScriptCard, ScriptView } from "@/lib/scripts"
import type { ClipView } from "@/lib/voice"
import { durationLabel, scenes as scenesOf, type Brief, type Review, type ScriptSource } from "@/lib/script/rules"

/* A smoke test: each of the Script tool's screens renders to HTML from
   plausible data without throwing, and says what it should. It does not
   click anything. The actions are server code, and the router belongs to
   a running app, so both are stood in for. */

vi.mock("@/app/studio/script/actions", () => ({
  saveScriptAction: vi.fn(),
  deleteScriptAction: vi.fn(),
  shareScriptAction: vi.fn(),
  unshareScriptAction: vi.fn(),
  copyScriptAction: vi.fn(),
  saveLookAction: vi.fn(),
  approveLookAction: vi.fn(),
  reopenLookAction: vi.fn(),
  addCharacterAction: vi.fn(),
  saveCharacterAction: vi.fn(),
  removeCharacterAction: vi.fn(),
  removeFrameAction: vi.fn(),
  chooseVoiceAction: vi.fn(),
  removeClipAction: vi.fn(),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/studio/script",
}))

const source = (over: Partial<ScriptSource>): ScriptSource => ({
  key: "p1",
  title: "The Dhammapada",
  reference: "1-5",
  text: "Hatred is never appeased by hatred in this world. By non-hatred alone is hatred appeased.",
  textId: "t1",
  editionId: "e1",
  segmentIds: ["s1"],
  ...over,
})

const body = [
  "## Opening",
  "Someone cuts in front of you, and the heat **rises**.",
  'The verse says, "Hatred is never appeased by hatred in this world." [[p1]]',
  "> Patience is not weakness. [[p2]]",
  'Another line has it: "Anger always wins in the end." [[p3]]',
].join("\n\n")

const sources = [
  source({}),
  source({
    key: "p2",
    title: "The Way of the Bodhisattva",
    reference: null,
    text: "There is no evil like hatred, and no fortitude like patience.",
  }),
  source({ key: "p3", title: "Udanavarga", reference: "20", text: "One who has conquered anger sleeps at ease." }),
  // Found by the run, but no longer cited in the text.
  source({ key: "p4", title: "A text nobody cites", text: "Unused." }),
]

const script = (over: Partial<ScriptView>): ScriptView => ({
  id: "0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10",
  title: "When someone is rude to you",
  body,
  language: "en",
  durationSeconds: 120,
  status: "ready",
  errorMessage: null,
  sources,
  brief: null,
  review: null,
  revisedFromId: null,
  revisedIntoIds: [],
  look: { style: null, palette: null, format: "16:9", approvedAt: null, drawn: false, characters: [] },
  frames: [],
  audio: [],
  voice: "Kore",
  tags: ["patience", "anger"],
  shared: false,
  authorName: "Tenzin",
  mine: true,
  prompt: "A reflection on patience, for the moment someone is rude to you",
  createdAt: "2026-12-14T10:00:00.000Z",
  updatedAt: "2026-12-14T10:01:00.000Z",
  ...over,
})

const card = (over: Partial<ScriptCard>): ScriptCard => ({
  id: "c1",
  title: "When someone is rude to you",
  excerpt: "Someone cuts in front of you, and the heat rises.",
  tags: ["patience"],
  language: "en",
  durationSeconds: 120,
  status: "ready",
  shared: false,
  authorName: "Tenzin",
  at: "2026-12-14T10:00:00.000Z",
  ...over,
})

const member = (over: Partial<CharacterView>): CharacterView => ({
  id: "ch-1",
  name: "The fox",
  role: "character",
  description: "A young fox, rust-red, with a white chest.",
  features: "A notch in the left ear.",
  sheet: null,
  earlierSheets: [],
  sheetStatus: "none",
  errorMessage: null,
  ...over,
})
const look = (over: Partial<LookView>): LookView => ({
  style: "Gouache on rough paper, soft edges, warm evening light.",
  palette: "Ochre, rust, deep indigo.",
  format: "16:9",
  approvedAt: null,
  drawn: false,
  characters: [member({}), member({ id: "ch-2", name: "The henhouse", role: "place", description: "A low wooden hut.", features: "" })],
  ...over,
})

const clip = (over: Partial<ClipView>): ClipView => ({
  id: "cl-1",
  sceneIndex: 1,
  narration: "Opening Someone cuts in front of you, and the heat rises.",
  voice: "Kore",
  status: "recorded",
  errorMessage: null,
  sound: {
    id: "asset-c1",
    kind: "audio",
    mime: "audio/wav",
    bytes: 96_044,
    width: null,
    height: null,
    durationMs: 2_000,
    filename: "scene-1.wav",
    url: "https://bucket.example/scene-1.wav",
    altText: null,
  },
  durationMs: 2_000,
  stale: false,
  createdAt: "2026-12-15T10:00:00.000Z",
  ...over,
})

const frame = (over: Partial<FrameView>): FrameView => ({
  id: "fr-1",
  sceneIndex: 1,
  cue: "a monk sweeping a stone courtyard at dawn",
  prompt: "Wide shot: a monk, left of frame, sweeping a stone courtyard at dawn.",
  status: "drawn",
  errorMessage: null,
  picture: {
    id: "asset-f1",
    kind: "image",
    mime: "image/png",
    bytes: 64,
    width: 1920,
    height: 1080,
    durationMs: null,
    filename: "scene-1.png",
    url: "https://bucket.example/scene-1.png",
    altText: null,
  },
  stale: false,
  createdAt: "2026-12-15T10:00:00.000Z",
  ...over,
})

const brief: Brief = {
  meaning: "A fox learns that a kept promise is worth more than a quick meal.",
  character: "A young fox who wants to be trusted by the farm animals.",
  setting: "A farm at the edge of a forest, late summer.",
  beats: {
    hook: "The fox slips into the henhouse at night, and a hen asks it to wait until morning.",
    conflict: "The fox is hungry, and the other foxes laugh at a fox that waits.",
    journey: "It waits one night, then two, and the hunger grows.",
    turningPoint: "On the third morning the hen leads it to the fallen apples it had never seen.",
    transformation: "The fox shares the apples with the foxes that laughed.",
    lesson: "What is given freely feeds more than what is taken.",
  },
  teaching: "Generosity (dana), the first of the perfections.",
}

const review: Review = {
  understood: "A fox promises a hen to wait, and is fed in the end by waiting.",
  verdict: "pass",
  notes: [
    { scene: 2, problem: "The other foxes appear with no introduction.", fix: "Give them a line in the first scene.", sure: true },
    { scene: null, problem: "The lesson is said twice.", fix: "Say it once, at the end.", sure: false },
  ],
}

const turn = (over: Partial<Turn>): Turn => ({
  key: "turn-1",
  stage: "script",
  prompt: "A reflection on patience, for the moment someone is rude to you",
  durationSeconds: 120,
  phase: "writing",
  id: script({}).id,
  text: "",
  searches: [],
  brief: null,
  review: null,
  message: null,
  ...over,
})

/** A search that is over: each phrase matched, five passages of two texts were read, and `fresh` of them were new. */
const search = (queries: string[], fresh: number): Search => {
  const cost = { requests: queries.length, ms: 480 }
  return {
    queries,
    matched: { type: "matched", queries: queries.map((query, index) => ({ query, hits: 30 - index * 19 })), ...cost },
    chosen: { type: "chosen", passages: 5, texts: 2, ...cost },
    found: {
      type: "found",
      passages: fresh,
      read: Array.from({ length: 5 }, (_, index) => ({
        key: `p${index + 1}`,
        title: "The Way of the Bodhisattva",
        reference: `6-${index + 1}`,
        query: queries[0],
        fresh: index < fresh,
      })),
      ...cost,
    },
    unanswered: false,
  }
}

/** The HTML, without the comments React puts between adjacent pieces of text. `saved` is a script the page has already read back. */
function render(node: ReactNode, saved?: ScriptView) {
  const client = new QueryClient()
  if (saved) client.setQueryData(["script", saved.id], { script: saved })
  return renderToString(<QueryClientProvider client={client}>{node}</QueryClientProvider>).replaceAll("<!-- -->", "")
}

const thread = (over: Partial<Turn>, saved?: ScriptView) =>
  render(
    <ScriptThread
      turns={[turn(over)]}
      busy={false}
      closed={new Set()}
      onAgain={() => {}}
      onAnother={() => {}}
      onWrite={() => {}}
      onRevise={() => {}}
    />,
    saved,
  )

/** The Write page on a deployment that can write and search. */
const chat = (over: Partial<ComponentProps<typeof ScriptChat>> = {}) => <ScriptChat modelReady libraryReady {...over} />

describe("the Script tool's screens render", () => {
  it("chat: before anything is asked, the question, the box with its length, and requests to start from", () => {
    const html = render(chat())
    expect(html).toContain("What story would you like to tell?")
    expect(html).toContain('aria-label="What the story is about"')
    expect(html).toContain("2 min")
    expect(html).toContain("about 280 words")
    // Nothing is typed yet, so there is nothing to send.
    expect(html).toMatch(/<button(?=[^>]*aria-label="Write the story")[^>]*aria-disabled="true"/)
    // One thumb, on the third of the eight stops, read out as a length.
    expect(html.match(/<input[^>]*type="range"/g)).toHaveLength(1)
    expect(html).toContain('aria-valuetext="2 min, about 280 words"')
    // The slider has no word beside it: what it says is written after it.
    expect(html).not.toContain(">Length<")
    expect(html).toContain('aria-label="Length"')
    expect(html).toContain("Patience for children")
    expect(html).not.toContain("cannot be written here")
    // No thread until something is asked.
    expect(html).not.toContain('role="log"')
  })

  it("chat: begins with the request of a script being tried again", () => {
    const html = render(chat({ initialPrompt: "On impermanence", initialDuration: 300 }))
    expect(html).toContain("On impermanence")
    expect(html).toContain("about 700 words")
    // There is something to send.
    expect(html).toContain('aria-label="Write the story"')
    expect(html).not.toMatch(/<button(?=[^>]*aria-label="Write the story")[^>]*aria-disabled="true"/)
  })

  it("chat: says so where no script can be written, or none can draw on the library", () => {
    const off = render(chat({ modelReady: false }))
    expect(off).toContain("Scripts cannot be written here yet")
    expect(off).toMatch(/<textarea[^>]*disabled=""/)
    expect(off).toMatch(/<button(?=[^>]*aria-label="Write the story")[^>]*disabled=""/)
    expect(render(chat({ libraryReady: false }))).toContain("The WeBuddhist library is not connected here")
  })

  it("thread: the request with its length, and each search stage by stage as it goes", () => {
    const html = thread({
      stage: "brief",
      phase: "searching",
      searches: [search(["patience", "anger"], 3), { ...search(["forbearance"], 0), matched: null, chosen: null, found: null }],
    })
    expect(html).toContain('role="log"')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain("for the moment someone is rude to you")
    expect(html).toContain("2 min · about 280 words")
    expect(html).toContain("Read your request")
    // The first search is over: what it asked, what it chose, what it read.
    expect(html).toContain("Searched the WeBuddhist library")
    expect(html).toContain("2 phrases")
    // How many spots a phrase matched is not a number a creator can use, so it is not shown.
    expect(html).not.toContain("places")
    expect(html).not.toContain("41")
    expect(html).toContain("Chose 5 passages from 2 texts")
    expect(html).toContain("Read 5 passages")
    expect(html).toContain("3 new")
    // The second has only been asked for.
    expect(html).toContain("Searching the WeBuddhist library")
    expect(html).toContain("1 phrase")
    expect(html).not.toContain("Planning the story")
    expect(html).not.toContain("Open the script")
  })

  it("thread: the run is one line, the step it is at while it goes and what it came to once over, with the steps behind it", () => {
    // While it goes, the line is the step it is at.
    const choosing = thread({ phase: "searching", searches: [{ ...search(["patience"], 0), chosen: null, found: null }] })
    expect(choosing.split("Choosing passages").length - 1).toBe(2)
    // Once over, the line is what the searches came to, and the steps are there but folded.
    const over = thread({ stage: "brief", phase: "done", brief, searches: [search(["patience", "anger"], 3), search(["forbearance"], 1)] })
    expect(over.split("Searched the WeBuddhist library").length - 1).toBe(3)
    expect(over).toContain("10 passages")
    expect(over).toContain("Planned the story")
    expect(over).toMatch(/<div[^>]*hidden=""[^>]*data-slot="trace-collapsible-content"/)
  })

  it("thread: shows the stage a search has reached, and no further", () => {
    const choosing = thread({ phase: "searching", searches: [{ ...search(["patience"], 0), chosen: null, found: null }] })
    expect(choosing).toContain("Choosing passages")
    expect(choosing).not.toContain("Reading")
    const reading = thread({ phase: "searching", searches: [{ ...search(["patience"], 0), found: null }] })
    expect(reading).toContain("Reading 5 passages")
    expect(reading).not.toContain("Read 5 passages")
  })

  it("thread: says it is writing between the last search and the first words", () => {
    expect(thread({ phase: "searching", searches: [search(["patience"], 0)] })).toContain("Writing the script")
    expect(thread({ phase: "searching", searches: [search(["patience"], 0)] })).toContain("nothing new")
  })

  it("thread: a search the library did not answer says so, and the run goes on to write", () => {
    const silent = { type: "matched" as const, queries: [{ query: "patience", hits: 0, failed: true as const }], requests: 0, ms: 9 }
    const unanswered = thread({
      phase: "searching",
      searches: [{ ...search(["patience"], 0), matched: silent, chosen: null, found: null, unanswered: true }],
    })
    expect(unanswered).toContain("The WeBuddhist library did not answer")
    expect(unanswered).not.toContain("Choosing passages")
    expect(unanswered).toContain("Writing the script")
    const unreached = thread({
      phase: "searching",
      searches: [{ ...search(["patience"], 0), matched: null, chosen: null, found: null, unanswered: true }],
    })
    expect(unreached).toContain("Could not reach the WeBuddhist library")
  })

  it("thread: a search that matched nothing has nothing to read", () => {
    const nothing = search(["how to deal with anger"], 0)
    const html = thread({
      phase: "searching",
      searches: [
        {
          ...nothing,
          matched: { ...nothing.matched!, queries: [{ query: "how to deal with anger", hits: 0 }] },
          chosen: { ...nothing.chosen!, passages: 0, texts: 0 },
          found: { ...nothing.found!, read: [] },
        },
      ],
    })
    expect(html).toContain("1 phrase")
    expect(html).toContain("Found no passage to read")
    expect(html).toContain("no phrase matched")
    expect(html).not.toContain("Read 0 passages")
  })

  it("thread: the script as it arrives, its marks not yet leading anywhere", () => {
    const html = thread({ phase: "writing", text: "Someone cuts in front of you. [[p1]]" })
    expect(html).toContain("Someone cuts in front of you.")
    expect(html).not.toContain("[[p1]]")
    expect(html).not.toContain("#source-p1")
    expect(html).not.toContain("Writing the script")
  })

  it("thread: a finished script is the saved one, with its title, its passages and the way to its page", () => {
    const saved = script({})
    const html = thread({ phase: "done", text: "What was heard, before it was saved." }, saved)
    expect(html).toContain('aria-busy="false"')
    expect(html).toContain("When someone is rude to you")
    expect(html).not.toContain("What was heard")
    expect(html).toContain(`href="/studio/script/${saved.id}#source-p1"`)
    expect(html).toContain("Cites 3 passages from the WeBuddhist library")
    expect(html).toContain("words, about")
    expect(html).toMatch(new RegExp(`<a[^>]*href="/studio/script/${saved.id}"[^>]*>Open the script`))
    expect(html).toContain("Copy text")
  })

  it("thread: a finished script that cites nothing says so", () => {
    expect(thread({ phase: "done" }, script({ body: "Only my own words.", sources: [] }))).toContain(
      "Cites no passage from the WeBuddhist library",
    )
  })

  it("thread: a request that was refused says why and offers itself again", () => {
    const html = thread({ stage: "brief", phase: "failed", id: null, message: "You have asked for 30 scripts today." })
    expect(html).toContain("The story was not planned")
    expect(html).toContain("You have asked for 30 scripts today.")
    expect(html).toContain("Use this request again")
    // Nothing ran, so there is no run to show.
    expect(html).not.toContain("Read your request")
  })

  it("thread: a run that failed shows how far it got, and a search it never finished", () => {
    const html = thread({
      phase: "failed",
      message: "The model stopped answering.",
      searches: [{ ...search(["anger"], 0), matched: null, chosen: null, found: null }],
    })
    expect(html).toContain("Stopped searching the WeBuddhist library")
    expect(html).toContain("The model stopped answering.")
  })

  it("thread: a planned story is a card of its plan, open to edit, with the way to write it or try another", () => {
    const html = thread({ stage: "brief", phase: "done", brief })
    expect(html).toContain("Planned the story")
    expect(html).toContain('aria-label="The story&#x27;s plan"')
    expect(html).toContain("A fox learns that a kept promise")
    expect(html).toContain("Turning point")
    expect(html).toContain("<textarea")
    expect(html).toContain("Write the script")
    expect(html).toContain("Try another story")
    expect(html).not.toContain("Open the script")
    // Once the script has been asked from it, the plan is read-only.
    const closed = render(
      <ScriptThread
        turns={[turn({ stage: "brief", phase: "done", brief })]}
        busy
        closed={new Set([script({}).id])}
        onAgain={() => {}}
        onAnother={() => {}}
        onWrite={() => {}}
        onRevise={() => {}}
      />,
    )
    expect(closed).not.toContain("<textarea")
    expect(closed).not.toContain("Write the script")
    expect(closed).toContain("A fox learns that a kept promise")
  })

  it("thread: a writing turn says what was pressed and shows the saved script, with no review under it, even one the script has", () => {
    const saved = script({ review })
    const html = thread({ stage: "script", phase: "done", brief }, saved)
    expect(html).toContain("Write the script from this plan.")
    expect(html).not.toContain("about 280 words")
    expect(html).toContain("When someone is rude to you")
    expect(html).toContain("Open the script")
    expect(html).not.toContain("fresh eyes")
    expect(html).not.toContain("A listener would follow this story.")
    expect(html).not.toContain("Revise the script")
    // Nor under the plan's turn, which reads the same saved script.
    const plan = thread({ stage: "brief", phase: "done", brief }, saved)
    expect(plan).toContain("Planned the story")
    expect(plan).not.toContain("A listener would follow this story.")
    // A revision turn carries the creator's notes.
    expect(thread({ stage: "revise", phase: "writing", prompt: "Make the hen kinder." })).toContain("Make the hen kinder.")
    expect(thread({ stage: "revise", phase: "writing", prompt: "" })).toContain("Revise the script with the reviewer")
  })

  it("thread: a review turn is the command, the reviewer's line, and then its card with the way to revise", () => {
    const reading = thread({ stage: "review", phase: "reviewing", prompt: "" })
    expect(reading).toContain("/review")
    expect(reading).toContain("Reading it with fresh eyes")
    expect(reading).not.toContain("Read your request")

    const read = thread({ stage: "review", phase: "done", prompt: "", review }, script({ review }))
    expect(read).toContain("Read it with fresh eyes")
    expect(read).toContain("A listener would follow this story.")
    expect(read).toContain("A fox promises a hen")
    expect(read).toContain("Revise the script")
    // The script itself is not repeated under the review, and the review is not the script's page.
    expect(read).not.toContain("When someone is rude to you")
    expect(read).not.toContain("Open the script")

    const failed = thread({ stage: "review", phase: "failed", prompt: "", message: "The reviewer finished without a review. Try again." })
    expect(failed).toContain("The script was not reviewed")
    expect(failed).toContain("The reviewer finished without a review.")
  })

  it("thread: a run out of hearing says the script is still being written, then shows it", () => {
    const html = thread({ phase: "lost", text: "Half a sentence" })
    expect(html).toContain("the script is still being written")
    expect(html).not.toContain("Half a sentence")
    expect(thread({ phase: "lost" }, script({}))).toContain("When someone is rude to you")
    const failed = thread({ phase: "lost" }, script({ status: "failed", errorMessage: "The run was interrupted." }))
    expect(failed).toContain("The run was interrupted.")
  })

  it("text: headings, emphasis, a quoted block, and each mark as the number of its source", () => {
    const html = render(<ScriptText body={body} />)
    expect(html).toContain("<h2")
    expect(html).toContain("<strong>rises</strong>")
    expect(html).toContain("<blockquote")
    expect(html).not.toContain("[[")
    expect(html).toContain('href="#source-p1"')
    expect(html).toContain('aria-label="Source 3"')
  })

  it("text: its marks lead to another page's sources when told to, and nowhere when there are none yet", () => {
    expect(render(<ScriptText body={body} sourcesAt="/studio/script/abc" />)).toContain('href="/studio/script/abc#source-p1"')
    const plain = render(<ScriptText body={body} sourcesAt={null} />)
    expect(plain).not.toContain("href=")
    expect(plain).toContain('<span class="sr-only">Source </span>1')
  })

  it("text: a scene's notes are not spoken, and are not shown", () => {
    const html = render(
      <ScriptText
        body={
          "[Visual: a courtyard at dawn]\n[Audio: a bell]\nThe words. [[p1]]\n\n[Visual: hands at rest]\n[Text: Patience]\n\nMore words."
        }
      />,
    )
    expect(html).not.toContain("Visual")
    expect(html).not.toContain("courtyard")
    expect(html).not.toContain("bell")
    expect(html).not.toContain("Patience")
    expect(html).toContain("The words.")
    expect(html).toContain("More words.")
  })

  it("scenes: one per paragraph, with when it begins and ends, its three sections and the words with the script's source numbers", () => {
    const cued = [
      "[Visual: a stone courtyard at dawn, wide shot]\n[Audio: a single bell, then wind]\nSomeone cuts in front of you, and the heat rises before you have decided anything.",
      'The verse says, "Hatred is never appeased by hatred in this world." [[p1]]',
      "[Text: Patience]\n[Visual: hands at rest on a wooden table]\nPatience is not weakness, whatever the moment says. [[p2]]",
    ].join("\n\n")
    const list = scenesOf(cued)
    expect(list.map((scene) => scene.index)).toEqual([1, 2, 3])
    const html = list
      .map((scene) =>
        render(
          <>
            <SceneTimes scene={scene} />
            <SceneSections scene={scene} body={cued} sourcesAt="/studio/script/abc" />
          </>,
        ),
      )
      .join("")
    expect(html).toContain("0:00 to 0:")
    expect(html).toContain("Visual direction")
    expect(html).toContain("a stone courtyard at dawn, wide shot")
    expect(html).toContain("Voice-over and audio")
    expect(html).toContain("a single bell, then wind")
    expect(html).toContain("No visual note")
    expect(html).toContain("No audio note")
    // On-screen text is a section only where a scene has some.
    expect(html.split("On-screen text").length - 1).toBe(1)
    expect(html).toContain("Patience</")
    expect(html).not.toContain("[Visual")
    expect(html).not.toContain("[Text")
    // The second scene's mark is the script's first source, the third's its second.
    expect(html).toContain('href="/studio/script/abc#source-p1"')
    expect(html).toContain('aria-label="Source 2"')
    expect(render(<SceneSummary scenes={list} />)).toContain("3 scenes, about")
  })

  it("scenes: writing without spaces has scenes but no times", () => {
    const body = "[Visual: prayer flags]\nབདེ་བ་ནི་སེམས་ཀྱི་རང་བཞིན་ཡིན།"
    const list = scenesOf(body)
    const html = render(
      <>
        <SceneTimes scene={list[0]} />
        <SceneSections scene={list[0]} body={body} />
        <SceneSummary scenes={list} />
      </>,
    )
    expect(html).toContain("prayer flags")
    expect(html).not.toContain("0:00")
    expect(html).toContain("1 scene.")
    expect(html).toContain("cannot be timed until every scene is recorded")
    expect(render(<SceneSummary scenes={[]} />)).toBe("")
  })

  it("text: writes what it is given as text, never as HTML", () => {
    const html = render(<ScriptText body={'<img src=x onerror="alert(1)"> and [a link](javascript:alert(1))'} />)
    expect(html).not.toContain("<img")
    expect(html).not.toContain("<a")
  })

  it("sources: the cited passages in order, each closed, with a link to it on WeBuddhist", () => {
    const html = render(<Sources body={body} sources={sources} />)
    expect(html.indexOf("The Dhammapada")).toBeLessThan(html.indexOf("The Way of the Bodhisattva"))
    // Under a title, the passage's number within its text; a passage that has none has only the link.
    expect(html).toMatch(/>1-5<\/span>/)
    // Every one begins closed: its passage is behind its row.
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(3)
    expect(html).not.toContain("By non-hatred alone is hatred appeased.")
    // The link shows without opening the row, and is not inside the button that opens it.
    expect(html.match(/Read on WeBuddhist/g)).toHaveLength(3)
    expect(html).toContain('href="https://webuddhist.com/chapter?text_id=e1&amp;segment_id=s1"')
    expect(html.split("</button>").every((upTo) => !upTo.slice(upTo.lastIndexOf("<button")).includes("<a "))).toBe(true)
    expect(html).not.toContain("A text nobody cites")
  })

  it("sources: says so when the script cites nothing", () => {
    expect(render(<Sources body="No scripture here." sources={[]} />)).toContain("cites no passage from the WeBuddhist library")
  })

  it("script: its owner reads it with its length, its sources and what was asked, and can edit, copy and delete", () => {
    const html = render(<ScriptReader script={script({})} />)
    expect(html).toContain("When someone is rude to you")
    expect(html).toContain("Written for 2 min")
    expect(html).toMatch(/\d+ words, about \d+ sec to say/)
    expect(html).toContain("Sources")
    // What was asked is under the title, before the script and its sources.
    expect(html.indexOf("What you asked for")).toBeLessThan(html.indexOf("Copy text"))
    expect(html).toContain("Copy text")
    expect(html).toContain("Copy scenes")
    // The script is read as it is; its scenes are the storyboard's.
    expect(html).toMatch(/role="tab"[^>]*>Script</)
    expect(html).not.toMatch(/role="tab"[^>]*>Scenes</)
    expect(html).toContain("Edit")
    expect(html).toContain("Delete")
    expect(html).not.toContain("By Tenzin")
    // Not shared: it can be, and its tags are not yet anyone's to follow.
    expect(html).toMatch(/<button[^>]*>(<svg.*?<\/svg>)?Share</)
    expect(html).not.toContain("/studio/script/directory?tag=")
    expect(html).not.toContain("Use as a starting point")
  })

  it("script: a shared one says so to its owner, and its tags lead to the directory", () => {
    const html = render(<ScriptReader script={script({ shared: true, tags: ["patience", "loving kindness"] })} />)
    expect(html).toMatch(/<button[^>]*>(<svg.*?<\/svg>)?Shared</)
    expect(html).toContain('href="/studio/script/directory?tag=patience"')
    expect(html).toContain('href="/studio/script/directory?tag=loving%20kindness"')
  })

  it("script: another creator's shared script is read-only, and says whose it is", () => {
    const html = render(<ScriptReader script={script({ mine: false, shared: true, prompt: null, authorName: "Pema" })} />)
    expect(html).toContain("By Pema")
    expect(html).toContain("Use as a starting point")
    expect(html).toContain("Copy text")
    expect(html).not.toMatch(/>Shared?</)
    expect(html).not.toContain("Edit")
    expect(html).not.toContain("Delete")
    expect(html).not.toContain("What you asked for")
  })

  it("script: writing without spaces is given no count of words", () => {
    const html = render(<ScriptReader script={script({ language: "bo", body: "བདེ་བ་ནི་སེམས་ཀྱི་རང་བཞིན་ཡིན།", sources: [] })} />)
    expect(html).toContain("Written for 2 min")
    expect(html).not.toContain("to say")
  })

  it("script: one still being written says so, and what was asked", () => {
    const html = render(<ScriptReader script={script({ status: "generating", title: "", body: "", sources: [] })} />)
    expect(html).toContain("Your story is being planned")
    expect(render(<ScriptReader script={script({ status: "generating", title: "", body: "", sources: [], brief })} />)).toContain(
      "Your script is being written",
    )
    expect(html).toContain("A reflection on patience")
    expect(html).not.toContain("Copy text")
  })

  it("script: one that failed says why and offers the request again", () => {
    const failed = script({
      status: "failed",
      title: "",
      body: "",
      sources: [],
      errorMessage: "The model was busy. Try again in a minute.",
    })
    const html = render(<ScriptReader script={failed} />)
    expect(html).toContain("This story was not planned")
    expect(html).toContain("The model was busy.")
    expect(html).toContain(`href="/studio/script?again=${failed.id}"`)
    expect(html).toContain("Delete")
    // Planned, then the writing failed: back to the plan, not to the request.
    const planned = render(<ScriptReader script={script({ ...failed, brief })} />)
    expect(planned).toContain("This script was not written")
    expect(planned).toContain(`href="/studio/script?resume=${failed.id}"`)
  })

  it("script: one planned and not written shows the plan and the way to go on", () => {
    const html = render(<ScriptReader script={script({ status: "briefed", title: "", body: "", sources: [], brief })} />)
    expect(html).toContain("planned, and not yet written")
    expect(html).toContain("A fox learns that a kept promise is worth more than a quick meal.")
    expect(html).toContain("Turning point")
    expect(html).toContain(`href="/studio/script?resume=${script({}).id}"`)
    expect(html).not.toContain("Copy text")
  })

  it("board: a finished script is five tabs, Story, Script, Characters, Storyboard and Voice, each saying where it stands", () => {
    const html = render(<ScriptReader script={script({ brief, review, revisedFromId: "earlier-id", revisedIntoIds: ["later-id"] })} />)
    // The five tabs are the stages, and there are no others.
    const tabs = html.match(/<button[^>]*role="tab"[^>]*>[\s\S]*?<\/button>/g) ?? []
    expect(tabs).toHaveLength(5)
    expect(
      tabs.map((tab) =>
        tab
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
      ),
    ).toEqual(["Story Planned", "Script Passed review", "Characters Not yet", "Storyboard Not yet", "Voice Not yet"])
    // The Script is the tab shown; the other stages are in the page, hidden.
    expect(tabs[1]).toContain('aria-selected="true"')
    expect(html.match(/<div[^>]*hidden=""[^>]*role="tabpanel"/g)?.length).toBe(4)
    // The plan is in the open in its tab.
    expect(html).toContain("A fox learns that a kept promise is worth more than a quick meal.")
    expect(html).toContain("Turning point")
    expect(html).toContain("Review")
    expect(html).toContain("A listener would follow this story.")
    expect(html).toContain("Scene 2")
    expect(html).not.toContain("Revise the script")
    expect(html).toContain('href="/studio/script/earlier-id"')
    expect(html).toContain('href="/studio/script/later-id"')
    // Someone else's shared script: the plan, but not the review, and no look to propose.
    const theirs = render(<ScriptReader script={script({ brief, review: null, mine: false, shared: true })} />)
    expect(theirs).toContain("A fox learns that a kept promise")
    expect(theirs).toContain("Not reviewed")
    expect(theirs).not.toContain("A listener would")
    expect(theirs).not.toContain("Propose the look")
    expect(theirs).toContain("No cast yet.")
  })

  it("board: a script without a plan says so, and the look cannot be proposed from one", () => {
    const html = render(<ScriptReader script={script({})} />)
    expect(html).toContain("No plan")
    expect(html).toContain("written from the request alone")
    expect(html).toContain("Not reviewed")
    expect(html).toContain("no plan to propose from")
    expect(html).toContain("Add to the cast")
  })

  it("board: a failed review says the script needs work", () => {
    const html = render(<ScriptReader script={script({ review: { ...review, verdict: "fail" } })} />)
    expect(html).toContain("Needs work")
    expect(html).toContain("A listener would lose this story.")
  })

  it("characters: before the look is proposed, its owner is offered the proposal", () => {
    const html = render(<ScriptReader script={script({ brief })} drawing />)
    expect(html).toContain("Not yet")
    expect(html).toContain("Propose the look")
    expect(html).not.toContain("Approve the look</button>")
  })

  it("characters: an open look shows its style, its cast, and the way to edit, approve or propose again", () => {
    const html = render(<ScriptReader script={script({ brief, look: look({}) })} drawing />)
    expect(html).toContain("Open")
    expect(html).toContain("Gouache on rough paper")
    expect(html).toContain("Ochre, rust, deep indigo")
    expect(html).toContain("Wide (16:9)")
    expect(html).toContain("Approve the look")
    expect(html).toContain("Propose again")
    expect(html).toContain("The fox")
    expect(html).toContain("A notch in the left ear")
    expect(html).toContain("Character")
    expect(html).toContain("Place")
    expect(html).toContain("Add to the cast")
    // Nothing is drawn before approval.
    expect(html).not.toContain("Draw the sheet")
    expect(html).toContain("Remove The fox")
  })

  it("storyboard: nothing can be drawn before the look is approved, and the column says so", () => {
    const html = render(<ScriptReader script={script({ brief, look: look({}) })} drawing />)
    expect(html).toContain("Storyboard")
    expect(html).toContain("Approve the look first")
    expect(html).not.toContain("Draw all scenes")
    expect(html).not.toContain("Copy the storyboard")
  })

  it("storyboard: an approved look lets every scene be drawn, one or all", () => {
    const approvedLook = look({ approvedAt: "2026-12-15T10:00:00.000Z" })
    const html = render(<ScriptReader script={script({ brief, look: approvedLook })} drawing />)
    expect(html).toContain("Draw all scenes")
    expect(html).toContain("Draw the frame")
    expect(html).toContain("Scene 1")
    expect(html).toContain("Visual direction")
    expect(html).not.toContain("Copy the storyboard")
    // No sheet has been drawn, so the frames would not keep the cast the same, and the column says so first.
    expect(html).toContain("will not look the same from scene to scene")
    expect(html).toContain("The fox and The henhouse have no design sheet yet")
    expect(html).not.toContain("A frame already drawn stays")
    // A deployment without a picture model says so instead.
    const without = render(<ScriptReader script={script({ brief, look: approvedLook })} />)
    expect(without).not.toContain("Draw all scenes")
    expect(without).toContain("Pictures cannot be drawn on this deployment")
  })

  it("storyboard: the frames are shown where they are, stale ones and gone ones marked, and the table can be copied", () => {
    const frames = [
      frame({}),
      frame({
        id: "fr-2",
        sceneIndex: 2,
        cue: "an earlier direction",
        stale: true,
        picture: { ...frame({}).picture!, id: "asset-f2", url: "https://bucket.example/scene-2.png" },
      }),
      frame({ id: "fr-3", sceneIndex: 3, status: "drawing", prompt: null, picture: null }),
      frame({ id: "fr-4", sceneIndex: 4, status: "failed", errorMessage: "The picture model answered without a picture.", picture: null }),
      frame({
        id: "fr-9",
        sceneIndex: 9,
        stale: true,
        picture: { ...frame({}).picture!, id: "asset-f9", url: "https://bucket.example/scene-9.png" },
      }),
      // An earlier frame of scene 1, under the current one.
      frame({
        id: "fr-0",
        createdAt: "2026-12-15T09:00:00.000Z",
        picture: { ...frame({}).picture!, id: "asset-f0", url: "https://bucket.example/scene-0.png" },
      }),
    ]
    const approvedLook = look({ approvedAt: "2026-12-15T10:00:00.000Z", drawn: true })
    const html = render(<ScriptReader script={script({ brief, look: approvedLook, frames })} drawing />)
    expect(html).toContain("Drawing")
    expect(html).toContain('src="https://bucket.example/scene-1.png"')
    expect(html).toContain("Frame of scene 1")
    expect(html).toContain("One earlier frame")
    expect(html).toContain("The prompt it was drawn from")
    expect(html).toContain("Drawn for an earlier visual direction")
    expect(html).toContain("an earlier direction")
    expect(html).toContain("Redraw")
    expect(html).toContain("Being drawn")
    expect(html).toContain("Not drawn")
    expect(html).toContain("The picture model answered without a picture.")
    expect(html).toContain("Frames of scenes no longer in the script")
    expect(html).toContain("Remove the frame of scene 9")
    expect(html).toContain("Copy the storyboard")
    // Scenes 2 (stale) and 4 (failed) want a frame; 3 is being drawn.
    expect(html).toContain("Draw the 2 missing scenes")

    // Someone else's shared script: the pictures, and nothing to press.
    const theirs = render(<ScriptReader script={script({ brief, look: approvedLook, frames, mine: false, shared: true })} />)
    expect(theirs).toContain('src="https://bucket.example/scene-1.png"')
    expect(theirs).not.toContain("Draw the frame")
    expect(theirs).not.toContain("Remove the frame")
    expect(theirs).not.toContain("Draw the 2 missing")
  })

  it("voice: the owner chooses a voice and records the scenes, one or all; without the model the column says so", () => {
    const html = render(<ScriptReader script={script({ brief })} speaking />)
    expect(html).toContain("Voice")
    expect(html).toContain("Not yet")
    expect(html).toContain("Record all scenes")
    expect(html).toContain("Record the scene")
    expect(html).toContain("Clips already recorded keep theirs")
    expect(html).toContain("Kore")
    expect(html).not.toContain("Copy the storyboard")
    // A deployment without a voice model says so instead.
    const without = render(<ScriptReader script={script({ brief })} />)
    expect(without).not.toContain("Record all scenes")
    expect(without).toContain("The voice-over cannot be recorded on this deployment")
    // Someone else's shared script: nothing to press.
    const theirs = render(<ScriptReader script={script({ brief, mine: false, shared: true })} speaking />)
    expect(theirs).not.toContain("Record all scenes")
    expect(theirs).not.toContain("cannot be recorded")
  })

  it("voice: the clips are heard where they are, stale ones and gone ones marked", () => {
    const audio = [
      clip({}),
      clip({
        id: "cl-2",
        sceneIndex: 2,
        narration: "Some earlier words of the second scene.",
        stale: true,
        sound: { ...clip({}).sound!, id: "asset-c2", url: "https://bucket.example/scene-2.wav" },
      }),
      clip({ id: "cl-3", sceneIndex: 3, status: "recording", sound: null, durationMs: null }),
      clip({
        id: "cl-4",
        sceneIndex: 4,
        status: "failed",
        errorMessage: "The voice model answered without sound.",
        sound: null,
        durationMs: null,
      }),
      clip({
        id: "cl-9",
        sceneIndex: 9,
        stale: true,
        sound: { ...clip({}).sound!, id: "asset-c9", url: "https://bucket.example/scene-9.wav" },
      }),
      // An earlier clip of scene 1, under the current one.
      clip({
        id: "cl-0",
        createdAt: "2026-12-15T09:00:00.000Z",
        voice: "Puck",
        sound: { ...clip({}).sound!, id: "asset-c0", url: "https://bucket.example/scene-0.wav" },
      }),
    ]
    const html = render(<ScriptReader script={script({ brief, audio, voice: "Puck" })} speaking />)
    expect(html).toContain("Recording")
    expect(html).toContain('<audio controls="" preload="none" src="https://bucket.example/scene-1.wav"')
    expect(html).toContain("Clip of scene 1")
    expect(html).toContain("Read by Kore")
    expect(html).toContain("Save the sound")
    expect(html).toContain("One earlier clip")
    expect(html).toContain("Recorded for earlier words")
    expect(html).toContain("Some earlier words of the second scene.")
    expect(html).toContain("Record the new words")
    expect(html).toContain("Being recorded")
    expect(html).toContain("Not recorded")
    expect(html).toContain("The voice model answered without sound.")
    expect(html).toContain("Clips of scenes no longer in the script")
    expect(html).toContain("Remove the clip of scene 9")
    // Scenes 2 (stale) and 4 (failed) want a clip; 3 is being recorded.
    expect(html).toContain("Record the 2 missing scenes")
    // Not every scene is recorded, so the times are still the words'.
    expect(html).not.toContain("those of the voice-over itself")

    // Someone else's shared script: the sounds, and nothing to press.
    const theirs = render(<ScriptReader script={script({ brief, audio, mine: false, shared: true })} speaking />)
    expect(theirs).toContain('src="https://bucket.example/scene-1.wav"')
    expect(theirs).not.toContain("Record the scene")
    expect(theirs).not.toContain("Remove the clip")
  })

  it("voice: with a clip for every scene, the column reads recorded and the board's times are the recordings'", () => {
    const n = scenesOf(script({}).body).length
    const audio = Array.from({ length: n }, (_, index) =>
      clip({ id: `cl-${index + 1}`, sceneIndex: index + 1, durationMs: 10_000 * (index + 1) }),
    )
    const frames = [frame({})]
    const html = render(
      <ScriptReader script={script({ audio, frames, look: look({ approvedAt: "2026-12-15T10:00:00.000Z" }) })} speaking drawing />,
    )
    expect(html).toContain(">Recorded<")
    expect(html).not.toContain("Record the ")
    expect(html).toContain("Record again")
    expect(html).toContain("the times on this page are those of the voice-over itself")
    // Scene 2 begins where scene 1's ten seconds end, on the storyboard's card and the clip's alike.
    expect(html.split("0:10 to 0:30").length).toBe(3)
    // Under the storyboard, the summary says the times are the recordings', and how long they come to.
    expect(html).toContain("in the recorded voice-over")
    expect(html).toContain(`${durationLabel((10_000 * (n * (n + 1))) / 2 / 1000)} as recorded`)
    expect(render(<ScriptReader script={script({})} />)).toContain("read at an unhurried pace")
  })

  it("storyboard: with a frame for every scene, the column reads drawn", () => {
    const n = scenesOf(script({}).body).length
    const frames = Array.from({ length: n }, (_, index) => frame({ id: `fr-${index + 1}`, sceneIndex: index + 1 }))
    const html = render(<ScriptReader script={script({ look: look({ approvedAt: "2026-12-15T10:00:00.000Z" }), frames })} drawing />)
    expect(html).toContain(">Drawn<")
    expect(html).not.toContain("missing scene")
    // Drawn without any sheet: the warning stays, and says the frames are to be drawn again once the sheets are there.
    expect(html).toContain("A frame already drawn stays as it is")
  })

  it("characters: an approved look lets each sheet be drawn, and shows them where they are", () => {
    const sheet = {
      id: "asset-1",
      kind: "image" as const,
      mime: "image/png",
      bytes: 64,
      width: 1920,
      height: 1080,
      durationMs: null,
      filename: "fox.png",
      url: "https://bucket.example/fox.png",
      altText: null,
    }
    const approvedLook = look({
      approvedAt: "2026-12-15T10:00:00.000Z",
      drawn: true,
      characters: [
        member({ sheetStatus: "drawn", sheet, earlierSheets: [{ ...sheet, id: "asset-0", url: "https://bucket.example/fox-0.png" }] }),
        member({ id: "ch-2", name: "The henhouse", role: "place", sheetStatus: "drawing" }),
        member({
          id: "ch-3",
          name: "The bowl",
          role: "prop",
          sheetStatus: "failed",
          errorMessage: "The picture model answered without a picture.",
        }),
      ],
    })
    const html = render(<ScriptReader script={script({ brief, look: approvedLook })} drawing />)
    expect(html).toContain("Approved")
    expect(html).not.toContain("Approve the look")
    expect(html).not.toContain("Reopen")
    expect(html).toContain('src="https://bucket.example/fox.png"')
    expect(html).toContain("Design sheet of The fox")
    expect(html).toContain("One earlier sheet")
    expect(html).toContain("Draw again")
    expect(html).toContain("Being drawn")
    expect(html).toContain("Not drawn")
    expect(html).toContain("The picture model answered without a picture.")
    expect(html).toContain("Draw the sheet")
    // Every sheet drawn: the column says so.
    const all = render(
      <ScriptReader
        script={script({
          brief,
          look: look({ approvedAt: "2026-12-15T10:00:00.000Z", drawn: true, characters: [member({ sheetStatus: "drawn", sheet })] }),
        })}
        drawing
      />,
    )
    expect(all).toContain("Drawn")
    // And the storyboard no longer warns about the cast.
    expect(all).not.toContain("no design sheet yet")
    // Nothing drawn yet: the look can be opened again.
    const fresh = render(<ScriptReader script={script({ brief, look: look({ approvedAt: "2026-12-15T10:00:00.000Z" }) })} drawing />)
    expect(fresh).toContain("Reopen")
  })

  it("characters: where this deployment cannot draw, the sheets are not offered and the page says so", () => {
    const html = render(<ScriptReader script={script({ brief, look: look({ approvedAt: "2026-12-15T10:00:00.000Z" }) })} />)
    expect(html).toContain("Pictures cannot be drawn on this deployment")
    expect(html).not.toContain("Draw the sheet")
    expect(html).toContain("Edit")
  })

  it("characters: another creator sees the cast and the sheets, and none of the buttons", () => {
    const html = render(
      <ScriptReader
        script={script({ brief, mine: false, shared: true, look: look({ approvedAt: "2026-12-15T10:00:00.000Z" }) })}
        drawing
      />,
    )
    expect(html).toContain("The fox")
    expect(html).toContain("Gouache on rough paper")
    expect(html).not.toContain("Draw the sheet")
    expect(html).not.toContain("Remove The fox")
    expect(html).not.toContain("Add to the cast")
    expect(html).not.toContain("Reopen")
  })

  it("list: a creator's own scripts say where each stands", () => {
    const html = render(
      <ScriptList
        scripts={[
          card({}),
          card({ id: "c2", status: "generating", title: "On impermanence", excerpt: "" }),
          card({ id: "c3", status: "failed", title: "On karma", excerpt: "" }),
          card({ id: "c4", shared: true, tags: ["anger"] }),
        ]}
      />,
    )
    expect(html).toContain('href="/studio/script/c1"')
    expect(html).toContain("Private")
    expect(html).toContain("Being written")
    expect(html).toContain("Not written")
    expect(html).toContain("Shared")
    // Tags are what a shared script is found by; a private one does not show them.
    expect(html).toContain("anger")
    expect(html).not.toContain("patience")
    expect(html).not.toContain("By Tenzin")
  })

  it("list: the directory names each script's author and shows its tags", () => {
    const html = render(<ScriptList directory scripts={[card({ shared: true, authorName: "Pema" })]} />)
    expect(html).toContain("By Pema")
    expect(html).toContain("patience")
    expect(html).not.toContain("Shared")
  })
})
