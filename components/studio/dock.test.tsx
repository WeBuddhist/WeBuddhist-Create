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
      ["/studio/script", "/studio/script/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10"],
    ]) {
      const marked = current(renderToStaticMarkup(<DockItems pathname={pathname} />))
      expect(marked).toHaveLength(1)
      expect(marked[0]).toContain(`href="${tool}"`)
    }
  })

  it("lists the open tool's own pages, each with its icon, and only while that tool is open", () => {
    const html = renderToStaticMarkup(<DockItems pathname="/studio/script" />)
    expect(html).toContain('aria-label="Script pages"')
    const row = html.slice(html.indexOf('aria-label="Script pages"'), html.indexOf("</ul>"))
    expect(row.match(/<a\b/g)).toHaveLength(3)
    expect(row.match(/<svg\b/g)).toHaveLength(3)
    for (const name of ["Write", "My scripts", "Directory"]) expect(row).toContain(name)
    for (const pathname of ["/studio", "/studio/publish", null]) {
      expect(renderToStaticMarkup(<DockItems pathname={pathname} />)).not.toContain("My scripts")
    }
  })

  it("marks the page of the tool you are on, beside the tool", () => {
    for (const [place, pathname] of [
      ["/studio/script", "/studio/script"],
      ["/studio/script/scripts", "/studio/script/scripts"],
      ["/studio/script/directory", "/studio/script/directory"],
    ]) {
      const marked = current(renderToStaticMarkup(<DockItems pathname={pathname} />))
      // The page in the row above, and the tool itself in the row below.
      expect(marked).toHaveLength(2)
      expect(marked[0]).toContain(`href="${place}"`)
      expect(marked[1]).toContain('href="/studio/script"')
    }
    // A script's own page is none of the three.
    const html = renderToStaticMarkup(<DockItems pathname="/studio/script/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10" />)
    expect(html).toContain("My scripts")
    expect(current(html)).toHaveLength(1)
  })

  it("marks nothing before the address is known", () => {
    expect(current(renderToStaticMarkup(<DockItems pathname={null} />))).toHaveLength(0)
  })
})
