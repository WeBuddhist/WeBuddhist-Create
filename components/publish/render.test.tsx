import type { ReactNode } from "react"
import { renderToString } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

import { AccountsManager } from "@/components/publish/accounts-manager"
import { CalendarGrid } from "@/components/publish/calendar-grid"
import { Composer } from "@/components/publish/composer"
import { PostGrid } from "@/components/publish/post-grid"
import { PostProgress } from "@/components/publish/post-progress"
import type { MediaView } from "@/lib/media-rules"
import type { PostView } from "@/lib/posts"
import { blueskyRules } from "@/lib/publish/networks/bluesky/rules"
import { studioRules } from "@/lib/publish/networks/studio/rules"
import { youtubeRules } from "@/lib/publish/networks/youtube/rules"
import type { AccountView } from "@/lib/social-accounts"

/* A smoke test: each of the publisher's screens renders to HTML from
   plausible data without throwing, and says what it should. It does not
   click anything. The actions are server code, so they are stood in for. */

vi.mock("@/app/[locale]/studio/publish/actions", () => ({
  startDraftAction: vi.fn(),
  saveDraftAction: vi.fn(),
  publishNowAction: vi.fn(),
  schedulePostAction: vi.fn(),
  reschedulePostAction: vi.fn(),
  unschedulePostAction: vi.fn(),
  retryTargetAction: vi.fn(),
  markTargetPublishedAction: vi.fn(),
  deletePostAction: vi.fn(),
}))
vi.mock("@/app/[locale]/studio/publish/accounts/actions", () => ({
  connectWithCredentialsAction: vi.fn(),
  disconnectAccountAction: vi.fn(),
}))

const account = (over: Partial<AccountView>): AccountView => ({
  id: "a",
  network: "bluesky",
  displayName: "Tenzin",
  handle: "tenzin.bsky.social",
  avatarUrl: null,
  profileUrl: null,
  status: "active",
  statusReason: null,
  ...over,
})
const accounts = [
  account({}),
  account({ id: "y", network: "youtube", displayName: "Dharma Talks", handle: "dharmatalks" }),
  account({
    id: "b",
    network: "linkedin",
    displayName: "Dharma Notes",
    handle: null,
    status: "needs_reauth",
    statusReason: "The sign-in ran out.",
  }),
]

const video: MediaView = {
  id: "m1",
  kind: "video",
  mime: "video/mp4",
  bytes: 5_000_000,
  width: 1080,
  height: 1920,
  durationMs: 30_000,
  filename: "talk.mp4",
  url: null,
  altText: null,
}

const target = (over: Partial<PostView["targets"][number]>): PostView["targets"][number] => ({
  id: "t1",
  network: "bluesky",
  accountId: "a",
  accountName: "Tenzin",
  accountHandle: "tenzin.bsky.social",
  accountConnected: true,
  status: "published",
  bodyOverride: null,
  options: {},
  attemptCount: 1,
  errorMessage: null,
  externalUrl: null,
  runAt: null,
  ...over,
})

const post = (over: Partial<PostView>): PostView => ({
  id: "p1",
  body: "A verse for today",
  status: "draft",
  scheduledAt: null,
  timezone: null,
  publishedAt: null,
  updatedAt: "2026-12-07T10:00:00.000Z",
  media: [],
  targets: [],
  ...over,
})

/** The HTML, without the comments React puts between adjacent pieces of text. */
function render(node: ReactNode, client = new QueryClient()) {
  return renderToString(<QueryClientProvider client={client}>{node}</QueryClientProvider>).replaceAll("<!-- -->", "")
}

describe("the publisher's screens render", () => {
  it("composer: text, each chosen network's count, its preview, and the accounts", () => {
    const html = render(
      <Composer connectable={[]} storageReady post={post({ targets: [target({ status: "pending" })] })} accounts={accounts} />,
    )
    expect(html).toContain("A verse for today")
    expect(html).toContain("Bluesky 17 / 300")
    expect(html).toContain("needs reconnecting")
    expect(html).toContain("Use different text on")
    expect(html).toContain("Publish now")
    expect(html).toContain("Schedule")
    expect(html).toContain("Add images or video")
  })

  it("composer: blank on the front page, with no draft yet to delete or go back from", () => {
    const html = render(<Composer connectable={[]} storageReady post={null} accounts={accounts} />)
    expect(html).toContain("What do you want to share?")
    expect(html).toContain("Publish now")
    expect(html).toContain("Choose at least one account.")
    expect(html).not.toContain("Delete")
    expect(html).not.toContain("Back to gallery")
  })

  it("composer: names the networks not connected yet, with the way to connect them", () => {
    const html = render(
      <Composer connectable={["instagram", "bluesky", "youtube", "threads"]} storageReady post={null} accounts={accounts} />,
    )
    expect(html).toContain("Also on Instagram or Threads?")
    expect(html).toContain("Connect an account")
    expect(html).toContain('href="/studio/publish/accounts"')

    const all = render(<Composer connectable={["bluesky", "youtube"]} storageReady post={null} accounts={accounts} />)
    expect(all).not.toContain("Also on")
  })

  it("composer: a draft opened from the gallery can be deleted, and leads back there", () => {
    const html = render(<Composer connectable={[]} storageReady post={post({})} accounts={accounts} />)
    expect(html).toContain("Delete")
    expect(html).toContain('href="/studio/publish/gallery"')
  })

  it("composer: a network's own caption, its settings, and what it will not take", () => {
    const html = render(
      <Composer
        connectable={[]}
        storageReady
        accounts={accounts}
        post={post({
          media: [video],
          targets: [
            target({ status: "pending", bodyOverride: "Shorter for Bluesky" }),
            target({
              id: "t2",
              network: "youtube",
              accountId: "y",
              accountName: "Dharma Talks",
              status: "pending",
              options: { privacy: "unlisted" },
            }),
          ],
        })}
      />,
    )
    expect(html).toContain("Shorter for Bluesky")
    expect(html).toContain("Bluesky: own text")
    // YouTube has no title yet, so its tab is marked.
    expect(html).toContain("has a problem")
    expect(html).toContain("talk.mp4")
  })

  it("composer: text past a network's limit says by how much, not only in red", () => {
    const html = render(
      <Composer
        connectable={[]}
        storageReady
        post={post({ body: "a".repeat(310), targets: [target({ status: "pending" })] })}
        accounts={accounts}
      />,
    )
    expect(html).toContain("Bluesky 310 / 300 (10 over)")
    // The buttons that cannot be pressed point at the line that says why.
    expect(html).toContain("Fix what is marked for each network first.")
    expect(html.match(/aria-describedby="composer-status"/g)).toHaveLength(2)
  })

  it("composer: says so when there are no accounts, and when uploads are not set up", () => {
    const html = render(<Composer connectable={[]} storageReady={false} post={post({})} accounts={[]} />)
    expect(html).toContain("Connect an account to get started")
    expect(html).toContain('href="/studio/publish/accounts"')
    expect(html).not.toContain("Sandbox")
    expect(html).toContain("Uploads are not set up")
  })

  it("post: a scheduled post can be moved or taken back to a draft", () => {
    const html = render(
      <PostProgress
        workerOn
        post={post({ status: "scheduled", scheduledAt: "2026-12-09T03:30:00.000Z", targets: [target({ status: "pending" })] })}
      />,
    )
    expect(html).toContain("Scheduled")
    expect(html).toContain("Change the time")
    expect(html).toContain("takes it off the schedule")
    expect(html).not.toContain("Not started")
  })

  it("post: each account's outcome, the reason for a failure, and the ways to settle it", () => {
    const html = render(
      <PostProgress
        workerOn
        post={post({
          status: "partial",
          publishedAt: "2026-12-07T10:01:00.000Z",
          media: [video],
          targets: [
            target({}),
            target({
              id: "t2",
              accountId: "b",
              network: "linkedin",
              accountName: "Dharma Notes",
              status: "failed",
              errorMessage: "The network rejected it.",
            }),
            target({
              id: "t3",
              accountId: "y",
              accountName: "Dharma Talks",
              status: "uncertain",
              errorMessage: "It may or may not have gone out.",
            }),
          ],
        })}
      />,
    )
    expect(html).toContain("Partly published")
    expect(html).toContain("The network rejected it.")
    expect(html).toContain("Try again")
    expect(html).toContain("It did go out")
  })

  it("post: an account disconnected since the page last asked shows as disconnected", () => {
    // What the page was told while the post went out, still held by the tab: the channel by its name, the video's link.
    const sent = post({
      status: "published",
      targets: [
        target({ network: "youtube", accountName: "Dharma Talks", accountHandle: "dharmatalks", externalUrl: "https://youtu.be/abc" }),
      ],
    })
    const client = new QueryClient()
    client.setQueryData(["post-status", sent.id], { post: sent, workerOn: true })
    // Disconnecting changes the account and not the post, so the post is no newer than what the tab holds.
    const now = post({
      status: "published",
      targets: [target({ network: "youtube", accountName: "Disconnected YouTube account", accountHandle: null, accountConnected: false })],
    })

    for (const screen of [<PostProgress key="post" workerOn post={now} />, <PostGrid key="grid" workerOn posts={[now]} />]) {
      const html = render(screen, client)
      expect(html).not.toContain("Dharma Talks")
      expect(html).not.toContain("https://youtu.be/abc")
      expect(html).toContain("disconnected")
    }
  })

  it("post: each account has its network's mark; a disconnected one says so, and is greyed only where its posts were unlinked", () => {
    const html = render(
      <PostProgress
        workerOn
        post={post({
          status: "published",
          targets: [
            target({}),
            // YouTube forgets the account's name on disconnect, so the network's name stands in for it.
            target({
              id: "t2",
              accountId: "y",
              network: "youtube",
              accountName: "Disconnected YouTube account",
              accountHandle: null,
              accountConnected: false,
            }),
            // LinkedIn keeps it, and the post's link: only signed out, so not greyed.
            target({
              id: "t3",
              accountId: "b",
              network: "linkedin",
              accountName: "Dharma Notes",
              accountHandle: null,
              accountConnected: false,
            }),
          ],
        })}
      />,
    )
    expect(html).toContain(">Tenzin</span>")
    expect(html).toContain(">Bluesky · @tenzin.bsky.social</span>")
    expect(html).toContain(">YouTube</span>")
    expect(html).toContain(">Account disconnected</span>")
    expect(html).not.toContain("Disconnected YouTube account")
    expect(html).toContain(">Dharma Notes</span>")
    expect(html).toContain(">LinkedIn · Disconnected</span>")
    expect(html.match(/border-dashed/g)).toHaveLength(1)
    expect(html.match(/text-muted-foreground opacity-60/g)).toHaveLength(1)
  })

  it("post: warns when it is waiting and nothing is sending", () => {
    const html = render(<PostProgress workerOn={false} post={post({ status: "publishing", targets: [target({ status: "queued" })] })} />)
    expect(html).toContain("Nothing is sending posts on this machine")
  })

  it("grid: one card per post with its status and when it goes out", () => {
    const html = render(
      <PostGrid
        workerOn
        posts={[
          post({}),
          post({
            id: "p2",
            body: "",
            status: "published",
            targets: [
              target({}),
              target({ id: "t2", network: "youtube", accountName: "Disconnected YouTube account", accountConnected: false }),
              target({ id: "t5", accountId: "l", network: "linkedin", accountName: "Dharma Notes", accountConnected: false }),
            ],
          }),
          post({ id: "p3", body: "", media: [video], status: "scheduled", scheduledAt: "2026-12-09T03:30:00.000Z" }),
          post({
            id: "p4",
            body: "Recorded at the centre",
            media: [video],
            status: "published",
            targets: [target({ id: "t3", network: "youtube", options: { title: "A talk on patience" } })],
          }),
          post({
            id: "p5",
            body: "",
            media: [video],
            status: "published",
            targets: [target({ id: "t4", network: "youtube", options: { title: "Only a title" } })],
          }),
        ]}
      />,
    )
    expect(html).toContain("A verse for today")
    expect(html).toContain("Empty draft")
    expect(html.match(/No text/g)).toHaveLength(1)
    expect(html).toContain("Goes out")
    // A video is known by its title, with its description under it; a title alone is not "No text".
    expect(html.indexOf("A talk on patience")).toBeLessThan(html.indexOf("Recorded at the centre"))
    expect(html).toContain("Only a title")
    // Where it went is a cell with the network's mark and name, not the account's. A disconnected account greys it
    // only where that unlinked the post (YouTube); a signed-out LinkedIn account keeps its colour.
    expect(html).toContain('title="Bluesky: Published"')
    expect(html).toContain('title="YouTube (disconnected): Published"')
    expect(html).toContain('title="LinkedIn (disconnected): Published"')
    expect(html).toMatch(/<\/svg>YouTube<span class="sr-only"> \(disconnected\): Published<\/span>/)
    expect(html).not.toContain("Tenzin")
    expect(html.match(/text-muted-foreground opacity-60/g)).toHaveLength(1)
    expect(html.match(/decoration-dashed/g)).toHaveLength(1)
  })

  it("accounts: a card per network, holding its account or the way to connect one", () => {
    const networks = [
      { id: "bluesky", name: "Bluesky", connect: blueskyRules.connect as never },
      { id: "youtube", name: "YouTube", connect: youtubeRules.connect as never },
    ]
    const html = render(<AccountsManager signer={null} offers={{}} accounts={accounts} comingSoon={["Instagram"]} networks={networks} />)
    expect(html).toContain("Dharma Talks")
    expect(html).toContain("Needs reconnecting")
    expect(html).toContain("The sign-in ran out.")
    expect(html).toContain("Not open here yet: Instagram")
    // Every connected account can be disconnected, the one whose network is not open here included.
    expect(html.match(/Disconnect</g)).toHaveLength(3)
    // The account sits in its network's card, under what the card says about the network.
    expect(html.indexOf(youtubeRules.connect.intro)).toBeLessThan(html.indexOf("Dharma Talks"))
    // A connected network does not offer to connect again.
    expect(html).not.toContain('href="/api/connect/youtube/start"')
    expect(html).not.toContain("App password")

    // With nothing connected, each card holds the way in.
    const empty = render(<AccountsManager signer={null} offers={{}} accounts={[]} comingSoon={[]} networks={networks} />)
    expect(empty).toContain('href="/api/connect/youtube/start"')
    expect(empty).toContain("App password")
    expect(empty).not.toContain("Disconnect<")

    // An app password that stopped working is replaced through the form, beside the account it mends.
    const lapsed = render(
      <AccountsManager
        signer={null}
        offers={{}}
        accounts={[account({ status: "needs_reauth", statusReason: "The app password was revoked." })]}
        comingSoon={[]}
        networks={networks}
      />,
    )
    expect(lapsed).toContain("Connect it again below with a new app password.")
    expect(lapsed).toContain("App password")
  })

  it("accounts: a network that shares the studio's sign-in lists its spaces, with nothing to sign in to", () => {
    const networks = [{ id: "studio", name: "WeBuddhist Studio", connect: studioRules.connect as never }]
    const signer = { provider: "google" as const, email: "tenzin@example.com" }
    const place = (externalId: string, displayName: string) => ({ externalId, displayName, handle: null, avatarUrl: null })
    const connected = account({ id: "a-studio", network: "studio", displayName: "Morning Practice" })

    // Signed in there as they signed in here: the spaces not connected yet, all ticked, under the connected one.
    const listed = render(
      <AccountsManager
        signer={signer}
        offers={{ studio: [place("s2", "Teachings"), place("s3", "Reading Circle")] }}
        accounts={[connected]}
        comingSoon={[]}
        networks={networks}
      />,
    )
    expect(listed.indexOf("Morning Practice")).toBeLessThan(listed.indexOf("Teachings"))
    expect(listed).toContain("Reading Circle")
    expect(listed).toContain("Connect 2 spaces")
    expect(listed).not.toContain("Connect WeBuddhist Studio")

    // Every space connected: the card holds the accounts and nothing to press.
    const all = render(
      <AccountsManager signer={signer} offers={{ studio: [] }} accounts={[connected]} comingSoon={[]} networks={networks} />,
    )
    expect(all).not.toContain("Connect ")
    expect(all).not.toContain("by invitation")

    // No admin has added them yet: the card says how a space is joined, and where.
    const none = render(<AccountsManager signer={signer} offers={{ studio: [] }} accounts={[]} comingSoon={[]} networks={networks} />)
    expect(none).toContain("A space is joined by invitation")
    expect(none).toContain('href="https://studio.webuddhist.com"')
    expect(none).not.toContain("Connect WeBuddhist Studio")

    // The Studio did not sign them in at sign-in: the one button that does.
    const unlinked = render(<AccountsManager signer={signer} offers={{}} accounts={[]} comingSoon={[]} networks={networks} />)
    expect(unlinked).toContain("Connect WeBuddhist Studio")
    expect(unlinked).not.toContain("by invitation")
    // A space the Studio turned away is mended with the same button, beside the list.
    const lapsed = render(
      <AccountsManager
        signer={signer}
        offers={{ studio: [] }}
        accounts={[{ ...connected, status: "needs_reauth", statusReason: "The sign-in ran out." }]}
        comingSoon={[]}
        networks={networks}
      />,
    )
    expect(lapsed).toContain("Confirm who you are again below.")
    expect(lapsed).toContain("Connect WeBuddhist Studio")
  })

  it("calendar: the month's frame, Monday first", () => {
    const html = render(<CalendarGrid month="2026-12" posts={[post({ status: "scheduled", scheduledAt: "2026-12-09T03:30:00.000Z" })]} />)
    expect(html.indexOf("Mon")).toBeLessThan(html.indexOf("Sun"))
    // December 2026 starts on a Tuesday: the grid opens on Monday 30 November.
    expect(html).toMatch(/>30<\/span>/)
    // Each day says its full date to a screen reader, not a bare number.
    expect(html).toContain('<time dateTime="2026-11-30"')
    expect(html).toContain("Monday, November 30")
    // Posts are placed by the browser, in the reader's zone: the server holds the place.
    expect(html).toContain("Loading the month")
  })
})
