import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { currentPlace, StudioSidebarLinks } from "@/components/studio/studio-sidebar"
import { studioTools } from "@/components/studio/tools"

/* The sidebar's links, rendered to HTML for a few addresses. */

const render = (pathname: string | null) => renderToStaticMarkup(<StudioSidebarLinks pathname={pathname} />)
const current = (html: string) => [...html.matchAll(/<a\b[^>]*aria-current="page"[^>]*>/g)].map((match) => match[0])

describe("the studio's sidebar", () => {
  it("leads home and to every page of every tool that is built", () => {
    const html = render("/studio")
    for (const href of [
      "/studio",
      "/studio/library",
      "/studio/script",
      "/studio/script/scripts",
      "/studio/script/storybooks",
      "/studio/script/directory",
      "/studio/publish",
      "/studio/publish/gallery",
      "/studio/publish/accounts",
      "/studio/clipper",
    ]) {
      expect(html).toContain(`href="${href}"`)
    }
    expect(html.match(/<a\b/g)).toHaveLength(10)
  })

  it("names each built tool over its pages", () => {
    const html = render("/studio")
    for (const name of ["Library", "Script", "Publish", "Clipper"]) expect(html).toContain(`>${name}</h2>`)
  })

  it("has no tool left to announce as coming", () => {
    const html = render("/studio")
    expect(studioTools.every((tool) => tool.href)).toBe(true)
    expect(html).not.toContain('aria-disabled="true"')
    expect(html).not.toContain("coming soon")
  })

  it("marks the page you are on, and only that one", () => {
    for (const [pathname, href] of [
      ["/studio", "/studio"],
      ["/studio/script", "/studio/script"],
      ["/studio/script/scripts", "/studio/script/scripts"],
      // A post's own page is "Post".
      ["/studio/publish/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10", "/studio/publish"],
      // The gallery's pages are the gallery's, though "Post" begins their address too.
      ["/studio/publish/gallery/calendar", "/studio/publish/gallery"],
      ["/studio/publish/accounts", "/studio/publish/accounts"],
      // A video's own page is the Clipper's one place.
      ["/studio/clipper/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10", "/studio/clipper"],
    ]) {
      const marked = current(render(pathname))
      expect(marked).toHaveLength(1)
      expect(marked[0]).toContain(`href="${href}"`)
    }
  })

  it("marks nothing on a script's own page, or before the address is known", () => {
    for (const pathname of ["/studio/script/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10", null]) {
      expect(current(render(pathname))).toHaveLength(0)
    }
  })
})

describe("a tool's pages", () => {
  const places = (id: string) => studioTools.find((tool) => tool.id === id)?.places ?? []

  it("are Write, My scripts, Storybooks and Directory for Script, and Post, Gallery and Accounts for Publish", () => {
    expect(places("script").map((place) => place.name)).toEqual(["Write", "My scripts", "Storybooks", "Directory"])
    expect(places("publish").map((place) => place.name)).toEqual(["Post", "Gallery", "Accounts"])
    // Each says in a line what is there.
    for (const place of [...places("script"), ...places("publish")]) expect(place.description).not.toBe("")
  })

  it("mark the one you are on", () => {
    for (const href of ["/studio/script", "/studio/script/scripts", "/studio/script/storybooks", "/studio/script/directory"]) {
      expect(currentPlace(places("script"), href)?.href).toBe(href)
    }
  })

  it("mark none on a script's own page, or before the address is known", () => {
    expect(currentPlace(places("script"), "/studio/script/0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10")).toBeUndefined()
    expect(currentPlace(places("script"), null)).toBeUndefined()
  })
})
