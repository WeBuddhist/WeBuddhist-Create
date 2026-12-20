import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { AttentionMenu } from "@/components/studio/attention-menu"
import type { PostView } from "@/lib/posts"

/* The button at the top of the studio's home, rendered to HTML. It does
   not open the menu, so only the button itself is on the page. */

const post = (over: Partial<PostView>): PostView => ({
  id: "p",
  body: "A verse for the morning",
  status: "failed",
  scheduledAt: null,
  timezone: null,
  publishedAt: null,
  updatedAt: "2026-12-09T08:00:00.000Z",
  media: [],
  targets: [],
  ...over,
})

describe("the attention menu", () => {
  it("is nothing while every post has gone out", () => {
    expect(renderToStaticMarkup(<AttentionMenu posts={[]} total={0} />)).toBe("")
  })

  it("is a button that says it opens a menu and how many posts need attention, counting the ones it does not show", () => {
    const html = renderToStaticMarkup(<AttentionMenu posts={[post({ id: "f1" }), post({ id: "f2" })]} total={7} />)
    const button = html.match(/<button\b[^>]*>/)?.[0]
    expect(button).toContain('aria-haspopup="menu"')
    expect(button).toContain('aria-label="7 posts need attention"')
    expect(html).toContain("Needs attention")
    expect(html).toContain(">7<")
  })

  it("speaks of one post in the singular", () => {
    const html = renderToStaticMarkup(<AttentionMenu posts={[post({ id: "f1" })]} total={1} />)
    expect(html).toContain('aria-label="1 post needs attention"')
  })
})
