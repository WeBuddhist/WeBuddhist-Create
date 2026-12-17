import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { currentPlace, StudioNavItems } from "@/components/studio/studio-nav"
import { ToolNavLinks, type ToolNavLink } from "@/components/studio/tool-nav"
import { studioTools } from "@/components/studio/tools"

/* The header's links to the tools, and a tool's row of tabs, rendered to
   HTML for a few addresses. Nothing is clicked, so the menu Script opens
   stays shut: which of its pages is current is asked of the function. */

const current = (html: string) => [...html.matchAll(/<a\b[^>]*aria-current="page"[^>]*>/g)].map((match) => match[0])
const menuButton = (html: string) => html.match(/<button\b[^>]*aria-haspopup="menu"[^>]*>/)?.[0]

describe("the studio's links to its tools", () => {
  it("names every tool and leads to each that is built", () => {
    const html = renderToStaticMarkup(<StudioNavItems pathname="/studio" />)
    expect(html).toContain('href="/studio/publish"')
    for (const name of ["Library", "Script", "Skills", "Publish"]) expect(html).toContain(name)
  })

  it("says which tools are still coming, and does not link to them", () => {
    const html = renderToStaticMarkup(<StudioNavItems pathname="/studio" />)
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2)
    expect(html).toContain(", coming soon")
  })

  it("makes a tool with pages of its own a button that opens a menu, not a link", () => {
    const html = renderToStaticMarkup(<StudioNavItems pathname="/studio" />)
    expect(html.match(/<button\b/g)).toHaveLength(1)
    expect(menuButton(html)).toBeDefined()
    expect(html.match(/<a\b/g)).toHaveLength(1)
    expect(html).not.toContain('href="/studio/script"')
  })

  it("marks a tool on its own page and on every page under it", () => {
    for (const pathname of ["/studio/publish", "/studio/publish/gallery/calendar"]) {
      const html = renderToStaticMarkup(<StudioNavItems pathname={pathname} />)
      expect(current(html)).toHaveLength(1)
      expect(current(html)[0]).toContain('href="/studio/publish"')
      expect(menuButton(html)).not.toContain('data-current="')
    }
    for (const pathname of ["/studio/script", "/studio/script/scripts", "/studio/script/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10"]) {
      const html = renderToStaticMarkup(<StudioNavItems pathname={pathname} />)
      expect(current(html)).toHaveLength(0)
      expect(menuButton(html)).toContain('data-current="')
    }
  })

  it("marks nothing on the studio's home page, or before the address is known", () => {
    for (const pathname of ["/studio", null]) {
      const html = renderToStaticMarkup(<StudioNavItems pathname={pathname} />)
      expect(current(html)).toHaveLength(0)
      expect(menuButton(html)).not.toContain('data-current="')
    }
  })
})

describe("the pages in Script's menu", () => {
  const places = studioTools.find((tool) => tool.id === "script")?.places ?? []

  it("are Write, My scripts, Storybooks and Directory", () => {
    expect(places.map((place) => place.name)).toEqual(["Write", "My scripts", "Storybooks", "Directory"])
    // Each says in a line what is there.
    for (const place of places) expect(place.description).not.toBe("")
  })

  it("mark the one you are on", () => {
    for (const href of ["/studio/script", "/studio/script/scripts", "/studio/script/storybooks", "/studio/script/directory"]) {
      expect(currentPlace(places, href)?.href).toBe(href)
    }
  })

  it("mark none on a script's own page, or before the address is known", () => {
    expect(currentPlace(places, "/studio/script/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10")).toBeUndefined()
    expect(currentPlace(places, null)).toBeUndefined()
  })
})

describe("a tool's row of tabs", () => {
  const publish: ToolNavLink[] = [
    { href: "/studio/publish", label: "Post" },
    { href: "/studio/publish/gallery", label: "Gallery" },
    { href: "/studio/publish/accounts", label: "Accounts" },
  ]
  const marked = (pathname: string | null) =>
    current(renderToStaticMarkup(<ToolNavLinks label="Publish" links={publish} pathname={pathname} />))

  it("is named after its tool and links to each of its pages", () => {
    const html = renderToStaticMarkup(<ToolNavLinks label="Publish" links={publish} pathname={null} />)
    expect(html).toContain('aria-label="Publish"')
    expect(html.match(/<a\b/g)).toHaveLength(3)
    for (const name of ["Post", "Gallery", "Accounts"]) expect(html).toContain(name)
  })

  it("marks the page you are on, and the pages under it as that page", () => {
    for (const [href, pathname] of [
      ["/studio/publish", "/studio/publish"],
      // A post's own page is "Post".
      ["/studio/publish", "/studio/publish/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10"],
      // The gallery's pages are the gallery's, though "Post" begins their address too.
      ["/studio/publish/gallery", "/studio/publish/gallery/calendar"],
      ["/studio/publish/accounts", "/studio/publish/accounts"],
    ]) {
      const tabs = marked(pathname)
      expect(tabs).toHaveLength(1)
      expect(tabs[0]).toContain(`href="${href}"`)
    }
  })

  it("marks nothing before the address is known", () => {
    expect(marked(null)).toHaveLength(0)
  })
})
