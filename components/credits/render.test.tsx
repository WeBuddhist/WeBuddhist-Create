import type { ReactNode } from "react"
import { renderToString } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import { AskForMore } from "@/components/credits/ask-for-more"
import { CreatorsList } from "@/components/credits/creators-list"
import { RequestCard } from "@/components/credits/request-card"
import { CREDITS_KEY, CreditsRows } from "@/components/studio/credits-rows"
import type { CreatorView, WaitingRequest } from "@/lib/credits"
import type { CreditsSummary } from "@/lib/credits/rules"

/* A smoke test: the credits' screens render to HTML from plausible data
   without throwing, and say what they should. It does not click
   anything. The actions are server code, so they are stood in for. */

vi.mock("@/app/[locale]/studio/credits/actions", () => ({
  askForMoreAction: vi.fn(),
  decideRequestAction: vi.fn(),
  grantCreditsAction: vi.fn(),
  setUnlimitedAction: vi.fn(),
}))

const creator = (over: Partial<CreatorView> = {}): CreatorView => ({
  id: "0d4a6e0e-6f0b-4b7c-9d58-3f2f1f6f7a10",
  name: "Pema Lhamo",
  email: "pema@example.com",
  credits: 6,
  unlimited: false,
  admin: false,
  lifted: false,
  joinedAt: "2026-12-01T08:00:00.000Z",
  used: [
    { what: "frame", count: 18, credits: 72 },
    { what: "script", count: 3, credits: 6 },
  ],
  usedCredits: 78,
  ...over,
})

const waiting: WaitingRequest = {
  id: "5b0c0f0a-1c1d-4a59-9a0e-0a52c7b1a001",
  reason: "I teach at a nunnery school and am making a story a week for the children.",
  status: "pending",
  credits: null,
  lifted: false,
  reply: null,
  askedAt: "2026-12-20T08:00:00.000Z",
  decidedAt: null,
  creator: creator(),
}

/** The sidebar's rows as they are once the balance has been read. */
function rows(summary: CreditsSummary | null, pathname: string | null = "/studio") {
  const client = new QueryClient()
  if (summary) client.setQueryData(CREDITS_KEY, summary)
  const within = (children: ReactNode) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return renderToString(within(<CreditsRows row="row" pathname={pathname} />))
}

describe("the credits in the sidebar", () => {
  it("lead to the Credits page before the balance is known, and say nothing of it", () => {
    const html = rows(null)
    expect(html).toContain('href="/studio/credits"')
    expect(html).not.toContain("left")
    expect(html).not.toContain("/studio/credits/requests")
  })

  it("show what is left", () => {
    const html = rows({ credits: 1234, unlimited: false, admin: false, waiting: 0 })
    expect(html).toContain("1,234 left")
    expect(html).not.toContain("Credit requests")
  })

  it("say so when there is no limit", () => {
    const html = rows({ credits: 100, unlimited: true, admin: false, waiting: 0 })
    // By its name, with what the name means for anyone who cannot see how it is set.
    expect(html.replace(/<!-- -->/g, "")).toMatch(/Immeasurable<span class="sr-only"> \(no limit\)<\/span>/)
    expect(html).not.toContain("100 left")
  })

  it("give an admin the way to the requests, with how many wait", () => {
    const html = rows({ credits: 100, unlimited: true, admin: true, waiting: 2 }, "/studio/credits/requests")
    expect(html).toContain('href="/studio/credits/requests"')
    expect(html).toMatch(/Credit requests[\s\S]*2[\s\S]*waiting/)
    // Above the creator's own row, so that row does not move when this one arrives.
    expect(html.indexOf("Credit requests")).toBeLessThan(html.indexOf(">Credits"))
    // The requests' page is marked, not the creator's own Credits page that its address begins with.
    expect(html.match(/aria-current="page"/g)).toHaveLength(1)
    expect(html).toMatch(
      /<a\b[^>]*href="\/studio\/credits\/requests"[^>]*aria-current="page"|<a\b[^>]*aria-current="page"[^>]*href="\/studio\/credits\/requests"/,
    )
  })
})

describe("the credits' screens", () => {
  it("ask for a reason", () => {
    const html = renderToString(<AskForMore />)
    expect(html).toContain("What are you making, and who for?")
    expect(html).toContain("Ask for more credits")
  })

  it("show an admin who is asking, what they have made and why, with the three answers", () => {
    const html = renderToString(
      <ul>
        <RequestCard request={waiting} />
      </ul>,
    ).replace(/<!-- -->/g, "")
    expect(html).toContain("Pema Lhamo")
    expect(html).toContain("pema@example.com")
    expect(html).toContain("6 credits left")
    expect(html).toContain("Storyboard frame × 18")
    expect(html).toContain("78 credits in all")
    expect(html).toContain("a story a week for the children")
    for (const answer of ["Add 100 credits", "Lift their limit", "Decline"]) expect(html).toContain(answer)
  })

  it("list every creator, with no way to change an admin's limit", () => {
    const html = renderToString(
      <CreatorsList
        creators={[
          creator(),
          creator({ id: "a", name: null, email: "lifted@example.com", lifted: true, unlimited: true, used: [], usedCredits: 0 }),
          creator({ id: "b", name: "Admin", email: "admin@example.com", admin: true, unlimited: true }),
        ]}
      />,
    ).replace(/<!-- -->/g, "")
    // What each creator has made is for the requests above, not for this list.
    expect(html).not.toContain("Nothing made yet")
    expect(html).not.toContain("credits in all")
    expect(html.match(/Lift the limit/g)).toHaveLength(1)
    expect(html.match(/Put the limit back/g)).toHaveLength(1)
    expect(html.match(/>Add</g)).toHaveLength(3)
  })
})
