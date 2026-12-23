import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { SuggestCard, ToolCard } from "@/components/studio/tool-cards"
import { studioTools } from "@/components/studio/tools"

/* The tools on the studio's home, rendered to HTML. */

const built = studioTools.filter((tool) => tool.href)
// Every tool is built now; one without an address is still shown as coming, so the next one can be announced.
const coming = [{ ...built[0], id: "next", href: undefined, places: undefined }]

describe("a tool that can be opened", () => {
  it("is one link, to the tool, with its name and its line", () => {
    for (const tool of built) {
      const html = renderToStaticMarkup(<ToolCard tool={tool} />)
      expect(html).toContain(`href="${tool.href}"`)
      expect(html).toContain(tool.title)
      expect(html).toContain(tool.description)
      expect(html).toContain("Open")
      expect(html).not.toContain("Coming soon")
    }
  })

  it("shows its drawing as decoration only, on a paper of its own colour", () => {
    const html = renderToStaticMarkup(<ToolCard tool={built[0]} />)
    expect(html).toContain('alt=""')
    expect(html).toContain("aria-hidden")
    expect(html).toMatch(/--paper:oklch\(/)
    expect(html).toMatch(/--paper-dark:oklch\(/)
  })

  it("gives each tool a different paper", () => {
    const papers = studioTools.map((tool) => renderToStaticMarkup(<ToolCard tool={tool} />).match(/--paper:([^;]+)/)?.[1])
    expect(new Set(papers).size).toBe(studioTools.length)
  })
})

describe("a tool that is coming", () => {
  it("is not a link, says so, and keeps its picture", () => {
    for (const tool of [...coming, { ...coming[0], id: built[0].id }]) {
      const html = renderToStaticMarkup(<ToolCard tool={tool} />)
      expect(html).not.toContain("href=")
      expect(html).toContain("Coming soon")
      expect(html).not.toContain(">Open<")
    }
    expect(renderToStaticMarkup(<ToolCard tool={{ ...coming[0], id: built[0].id }} />)).toContain('alt=""')
  })
})

describe("the band for the fifth tool", () => {
  it("is a link to the given address", () => {
    const html = renderToStaticMarkup(<SuggestCard href="mailto:hello@example.com?subject=hi" />)
    expect(html).toContain('href="mailto:hello@example.com?subject=hi"')
    expect(html).toContain("Suggest a feature")
  })
})
