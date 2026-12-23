import { describe, expect, it } from "vitest"

import { postLooks, targetLooks } from "@/components/publish/status-labels"
import { english } from "@/tests/messages"

/* A status has its English word twice: in status-labels.ts, for what is
   written outside a page (and for the callers that have not been moved to
   the page's language yet), and in the messages, for the page. These keep
   the two the same, and every status with a word in both. */
describe("status words", () => {
  it("a post's status says the same in the messages as in status-labels.ts", () => {
    const words = Object.fromEntries(Object.entries(postLooks).map(([status, look]) => [status, look.label]))
    expect(english.publish.status.post).toEqual(words)
  })

  it("a target's status says the same in the messages as in status-labels.ts", () => {
    const words = Object.fromEntries(Object.entries(targetLooks).map(([status, look]) => [status, look.label]))
    expect(english.publish.status.target).toEqual(words)
  })
})
