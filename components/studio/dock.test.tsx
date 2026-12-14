import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { DockItems } from "@/components/studio/dock"

/* The dock, rendered to HTML for a few addresses. It does not click anything. */

const current = (html: string) => [...html.matchAll(/<a\b[^>]*aria-current="page"[^>]*>/g)].map((match) => match[0])

describe("the studio's dock", () => {
  it("leads home and to each tool that is built", () => {
    const html = renderToStaticMarkup(<DockItems pathname="/studio" />)
    expect(html).toContain('aria-label="Home"')
    expect(html).toContain('href="/studio/script"')
    expect(html).toContain('href="/studio/publish"')
    for (const name of ["Library", "Script", "Skills", "Video", "Publish"]) expect(html).toContain(name)
  })

  it("says which tools are still coming, and does not link to them", () => {
    const html = renderToStaticMarkup(<DockItems pathname="/studio" />)
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(3)
    expect(html.match(/<a\b/g)).toHaveLength(3)
    expect(html).toContain(", coming soon")
  })

  it("marks home only on the home page", () => {
    const marked = current(renderToStaticMarkup(<DockItems pathname="/studio" />))
    expect(marked).toHaveLength(1)
    expect(marked[0]).toContain('aria-label="Home"')
  })

  it("marks a tool on its own page and on every page under it", () => {
    for (const [tool, pathname] of [
      ["/studio/publish", "/studio/publish"],
      ["/studio/publish", "/studio/publish/gallery/calendar"],
      ["/studio/script", "/studio/script"],
      ["/studio/script", "/studio/script/directory"],
    ]) {
      const marked = current(renderToStaticMarkup(<DockItems pathname={pathname} />))
      expect(marked).toHaveLength(1)
      expect(marked[0]).toContain(`href="${tool}"`)
    }
  })

  it("marks nothing before the address is known", () => {
    expect(current(renderToStaticMarkup(<DockItems pathname={null} />))).toHaveLength(0)
  })
})
