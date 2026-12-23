import type { Metadata } from "next"
import { Suspense, type ReactNode } from "react"

import { AskForMore } from "@/components/credits/ask-for-more"
import { HourglassIcon } from "@/components/icons"
import { LocalTime } from "@/components/local-time"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { requireUser } from "@/lib/auth"
import { creditsOf, type ActivityView, type RequestView } from "@/lib/credits"
import {
  CREDITS_HREF,
  creditsInWords,
  LOW_CREDITS,
  MADE_LABELS,
  NO_LIMIT_MEANS,
  NO_LIMIT_NAME,
  PRICES,
  STARTING_CREDITS,
  TRANSCRIPT_MINUTES_PER_CREDIT,
} from "@/lib/credits/rules"
import { db } from "@/lib/db"

export const metadata: Metadata = { title: "Credits" }

/* What each thing takes, in the order a piece of work meets them. */
const TAKES: { tool: string; rows: { what: string; credits: string }[] }[] = [
  { tool: "Library", rows: [{ what: "A search of the WeBuddhist library", credits: String(PRICES.search) }] },
  {
    tool: "Script",
    rows: [
      { what: "A story planned from your request", credits: String(PRICES.plan) },
      { what: "A script written", credits: String(PRICES.script) },
      { what: "A script written again with your notes", credits: String(PRICES.revise) },
      { what: "The look and the cast proposed", credits: String(PRICES.look) },
      { what: "A character sheet drawn", credits: String(PRICES.sheet) },
      { what: "A scene of the storyboard drawn", credits: String(PRICES.frame) },
      { what: "A scene read aloud", credits: String(PRICES.recording) },
      { what: "A storybook's cover drawn", credits: String(PRICES.cover) },
    ],
  },
  {
    tool: "Clipper",
    rows: [
      { what: "A video written down", credits: `1 for every ${TRANSCRIPT_MINUTES_PER_CREDIT} minutes` },
      { what: "Clips proposed from it", credits: String(PRICES.clips) },
    ],
  },
]

/* The creator's credits: what is left, the way to ask the team for more
   once they run low, what the team answered before, what each thing
   takes, and where the last of them went. Whose they are comes with the
   request, so everything under the heading streams in. */
export default function CreditsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Credits</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          The studio is free. What it writes, draws, reads aloud or clips for you takes a few credits each time, and everyone starts with{" "}
          {STARTING_CREDITS}. When yours run low, tell the team what you are making and they can add more.
        </p>
      </div>
      <Suspense fallback={<CreditsSkeleton />}>
        <Credits />
      </Suspense>
    </main>
  )
}

async function Credits() {
  const user = await requireUser(CREDITS_HREF)
  const view = await creditsOf(db(), user.id)

  return (
    <>
      <section aria-labelledby="credits-left" className="flex flex-col gap-1 rounded-lg border p-5">
        <h2 id="credits-left" className="text-sm font-medium text-muted-foreground">
          {view.unlimited ? "Your credits" : "Credits left"}
        </h2>
        {view.unlimited ? (
          <>
            <p className="font-heading text-4xl font-semibold tracking-tight">{NO_LIMIT_NAME}</p>
            <p className="text-sm text-muted-foreground">{NO_LIMIT_MEANS}</p>
            <p className="pt-1 text-xs text-muted-foreground">
              Named for the four immeasurables: kindness, compassion, joy and equanimity, wished for all beings without measure.
            </p>
          </>
        ) : (
          <>
            <p className="font-heading text-4xl font-semibold tracking-tight tabular-nums">{view.credits.toLocaleString("en")}</p>
            <p className="text-sm text-muted-foreground">
              {view.credits === 0
                ? "Everything you have made is still yours to edit, download and publish."
                : "A short illustrated story with its voice-over takes about 70."}
            </p>
          </>
        )}
      </section>

      {view.unlimited ? null : (
        <section aria-labelledby="more-credits" className="flex flex-col gap-3">
          <h2 id="more-credits" className="text-sm font-medium">
            More credits
          </h2>
          {view.waiting ? (
            <div className="flex flex-col gap-2 rounded-lg border p-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <HourglassIcon aria-hidden className="size-4 text-muted-foreground" />
                Your request is with the team
              </p>
              <p className="text-sm whitespace-pre-wrap text-muted-foreground">{view.waiting.reason}</p>
              <p className="text-xs text-muted-foreground">
                Asked <LocalTime iso={view.waiting.askedAt} />. The answer will show here.
              </p>
            </div>
          ) : view.canAsk ? (
            <AskForMore />
          ) : (
            <p className="text-sm text-muted-foreground">You can ask the team for more once you have fewer than {LOW_CREDITS} left.</p>
          )}
        </section>
      )}

      {view.answered.length > 0 ? (
        <section aria-labelledby="earlier-requests" className="flex flex-col gap-3">
          <h2 id="earlier-requests" className="text-sm font-medium">
            What the team answered
          </h2>
          <ul className="flex flex-col gap-2">
            {view.answered.map((request) => (
              <Answered key={request.id} request={request} />
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="what-things-take" className="flex flex-col gap-3">
        <h2 id="what-things-take" className="text-sm font-medium">
          What things take
        </h2>
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-sm">
            <caption className="sr-only">Credits taken by each thing the studio makes</caption>
            {TAKES.map((group) => (
              <tbody key={group.tool} className="border-b last:border-b-0">
                <tr>
                  <th scope="rowgroup" colSpan={2} className="bg-muted/50 px-4 py-1.5 text-start text-xs font-medium text-muted-foreground">
                    {group.tool}
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.what} className="border-t">
                    <th scope="row" className="px-4 py-2 text-start font-normal">
                      {row.what}
                    </th>
                    <td className="px-4 py-2 text-end whitespace-nowrap text-muted-foreground tabular-nums">{row.credits}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Work that fails gives its credits back. Editing, downloading, making a clip&rsquo;s video and publishing take none.
        </p>
      </section>

      {view.activity.length > 0 ? (
        <section aria-labelledby="recent-credits" className="flex flex-col gap-3">
          <h2 id="recent-credits" className="text-sm font-medium">
            Recently
          </h2>
          <ul className="divide-y rounded-lg border">
            {view.activity.map((line) => (
              <Line key={line.id} line={line} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

function Answered({ request }: { request: RequestView }) {
  const approved = request.status === "approved"
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={approved ? "secondary" : "outline"}>{approved ? "Approved" : "Not this time"}</Badge>
        {approved ? (
          <span className="text-sm font-medium">
            {request.lifted ? `Your limit was lifted: ${NO_LIMIT_NAME}` : `${creditsInWords(request.credits ?? 0)} added`}
          </span>
        ) : null}
        {request.decidedAt ? <LocalTime iso={request.decidedAt} className="ms-auto text-xs text-muted-foreground" /> : null}
      </div>
      {request.reply ? <p className="text-sm whitespace-pre-wrap">{request.reply}</p> : null}
      <p className="text-xs whitespace-pre-wrap text-muted-foreground">You asked: {request.reason}</p>
    </li>
  )
}

/** One line of where credits went or came from. */
function Line({ line }: { line: ActivityView }) {
  const made = line.what ? MADE_LABELS[line.what] : null
  let label: ReactNode
  if (line.kind === "grant") label = line.credits < 0 ? "Taken back by the team" : "Added by the team"
  else if (line.kind === "refund") label = made ? `Given back: ${made.toLowerCase()} that failed` : "Given back"
  else label = made ?? "Made"
  const times = line.count > 1 ? ` × ${line.count.toLocaleString("en")}` : ""

  return (
    <li className="flex items-baseline gap-3 px-4 py-2 text-sm">
      <span className="min-w-0 flex-1">
        {label}
        {times}
        {line.kind === "grant" && line.note ? <span className="block text-xs text-muted-foreground">{line.note}</span> : null}
      </span>
      <LocalTime iso={line.at} className="shrink-0 text-xs text-muted-foreground" />
      <span className="w-14 shrink-0 text-end text-muted-foreground tabular-nums">
        {line.counted ? (
          line.credits > 0 ? (
            `+${line.credits}`
          ) : (
            line.credits.toLocaleString("en").replace("-", "−")
          )
        ) : (
          <span className="sr-only">not counted</span>
        )}
      </span>
    </li>
  )
}

/* The page in outline: the balance, the way to ask, and the list of what things take. */
function CreditsSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-8">
      <span className="sr-only">Loading your credits</span>
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-96 w-full" />
    </div>
  )
}
