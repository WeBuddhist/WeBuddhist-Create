import type { ReactNode } from "react"
import { renderToString } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import { GenerateForm } from "@/components/script/generate-form"
import { ScriptList } from "@/components/script/script-list"
import { ScriptReader } from "@/components/script/script-reader"
import { ScriptText } from "@/components/script/script-text"
import { Sources } from "@/components/script/sources"
import type { ScriptCard, ScriptView } from "@/lib/scripts"
import type { ScriptSource } from "@/lib/script/rules"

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
  url: "https://example.org/dhammapada",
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
    url: null,
    text: "There is no evil like hatred, and no fortitude like patience.",
  }),
  source({ key: "p3", title: "Udanavarga", reference: "20", url: null, text: "One who has conquered anger sleeps at ease." }),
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

/** The HTML, without the comments React puts between adjacent pieces of text. */
function render(node: ReactNode) {
  return renderToString(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>).replaceAll("<!-- -->", "")
}

describe("the Script tool's screens render", () => {
  it("form: the request, the length with its words, and the button", () => {
    const html = render(<GenerateForm modelReady libraryReady />)
    expect(html).toContain("What is the script about?")
    expect(html).toContain("2 min")
    expect(html).toContain("about 280 words")
    expect(html).toContain("Write the script")
    // One thumb, on the third of the eight stops, read out as a length.
    expect(html.match(/<input[^>]*type="range"/g)).toHaveLength(1)
    expect(html).toContain('aria-valuetext="2 min"')
    expect(html).not.toContain("cannot be written here")
  })

  it("form: begins with the request of a script being tried again", () => {
    const html = render(<GenerateForm modelReady libraryReady initialPrompt="On impermanence" initialDuration={300} />)
    expect(html).toContain("On impermanence")
    expect(html).toContain("about 700 words")
  })

  it("form: says so where no script can be written, or none can draw on the library", () => {
    const off = render(<GenerateForm modelReady={false} libraryReady />)
    expect(off).toContain("Scripts cannot be written here yet")
    expect(off).toMatch(/<button[^>]*disabled[^>]*>(<svg.*?<\/svg>)?Write the script/)
    expect(render(<GenerateForm modelReady libraryReady={false} />)).toContain("The library is not connected here")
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

  it("text: writes what it is given as text, never as HTML", () => {
    const html = render(<ScriptText body={'<img src=x onerror="alert(1)"> and [a link](javascript:alert(1))'} />)
    expect(html).not.toContain("<img")
    expect(html).not.toContain("<a")
  })

  it("sources: the cited passages in order, each with how the script used it", () => {
    const html = render(<Sources body={body} sources={sources} language="en" />)
    expect(html.indexOf("The Dhammapada")).toBeLessThan(html.indexOf("The Way of the Bodhisattva"))
    expect(html).toMatch(/The Dhammapada<span[^>]*>, 1-5</)
    expect(html).toContain("Quoted word for word")
    expect(html).toContain("Drawn on, not quoted")
    expect(html).toContain("The quotation differs from the passage")
    expect(html).toContain('href="https://example.org/dhammapada"')
    expect(html).not.toContain("A text nobody cites")
  })

  it("sources: a quotation in another language is a translation, not a misquotation", () => {
    const html = render(<Sources body={body} sources={sources} language="hi" />)
    expect(html).toContain("Translated: read it against the passage")
    expect(html).not.toContain("The quotation differs from the passage")
  })

  it("sources: says so when the script cites nothing", () => {
    expect(render(<Sources body="No scripture here." sources={[]} language="en" />)).toContain("cites no passage from the library")
  })

  it("script: its owner reads it with its length, its sources and what was asked, and can edit, copy and delete", () => {
    const html = render(<ScriptReader script={script({})} />)
    expect(html).toContain("When someone is rude to you")
    expect(html).toContain("Written for 2 min")
    expect(html).toMatch(/\d+ words, about \d+ sec to say/)
    expect(html).toContain("Sources")
    expect(html).toContain("What you asked for")
    expect(html).toContain("Copy text")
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
    expect(html).toContain("Your script is being written")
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
    expect(html).toContain("This script was not written")
    expect(html).toContain("The model was busy.")
    expect(html).toContain(`href="/studio/script?again=${failed.id}"`)
    expect(html).toContain("Delete")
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
