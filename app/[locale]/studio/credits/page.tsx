import type { Metadata } from "next"
import { Suspense } from "react"
import { useFormatter, useTranslations } from "next-intl"
import { getFormatter, getTranslations } from "next-intl/server"

import { AskForMore } from "@/components/credits/ask-for-more"
import { HourglassIcon } from "@/components/icons"
import { LocalTime } from "@/components/local-time"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { requireUser } from "@/lib/auth"
import { creditsOf, type ActivityView, type RequestView } from "@/lib/credits"
import { CREDITS_HREF, LOW_CREDITS, STARTING_CREDITS } from "@/lib/credits/rules"
import { db } from "@/lib/db"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("credits.page")
  return { title: t("metaTitle") }
}

/* The creator's credits: what is left, the way to ask the team for more
   once they run low, what the team answered before, and where the last
   of them went. What each thing takes is in the guide (content/docs/
   credits.mdx), not here. Whose they are comes with the request, so
   everything under the heading streams in. */
export default function CreditsPage() {
  const t = useTranslations("credits.page")
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-8 sm:px-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("intro", { credits: STARTING_CREDITS })}</p>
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
  const t = await getTranslations("credits.page")
  const tNoLimit = await getTranslations("credits.noLimit")
  const format = await getFormatter()
  const { waiting } = view

  return (
    <>
      <section aria-labelledby="credits-left" className="flex flex-col gap-1 rounded-lg border p-5">
        <h2 id="credits-left" className="text-sm font-medium text-muted-foreground">
          {view.unlimited ? t("balance.yours") : t("balance.left")}
        </h2>
        {view.unlimited ? (
          <>
            <p className="font-heading text-4xl font-semibold tracking-tight">{tNoLimit("name")}</p>
            <p className="text-sm text-muted-foreground">{tNoLimit("means")}</p>
            <p className="pt-1 text-xs text-muted-foreground">{t("balance.named")}</p>
          </>
        ) : (
          <>
            <p className="font-heading text-4xl font-semibold tracking-tight tabular-nums">{format.number(view.credits)}</p>
            <p className="text-sm text-muted-foreground">{view.credits === 0 ? t("balance.none") : t("balance.worth")}</p>
          </>
        )}
      </section>

      {view.unlimited ? null : (
        <section aria-labelledby="more-credits" className="flex flex-col gap-3">
          <h2 id="more-credits" className="text-sm font-medium">
            {t("more.title")}
          </h2>
          {waiting ? (
            <div className="flex flex-col gap-2 rounded-lg border p-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <HourglassIcon aria-hidden className="size-4 text-muted-foreground" />
                {t("more.waiting")}
              </p>
              <p className="text-sm whitespace-pre-wrap text-muted-foreground">{waiting.reason}</p>
              <p className="text-xs text-muted-foreground">{t.rich("more.asked", { time: () => <LocalTime iso={waiting.askedAt} /> })}</p>
            </div>
          ) : view.canAsk ? (
            <AskForMore />
          ) : (
            <p className="text-sm text-muted-foreground">{t("more.notYet", { credits: LOW_CREDITS })}</p>
          )}
        </section>
      )}

      {view.answered.length > 0 ? (
        <section aria-labelledby="earlier-requests" className="flex flex-col gap-3">
          <h2 id="earlier-requests" className="text-sm font-medium">
            {t("answered.title")}
          </h2>
          <ul className="flex flex-col gap-2">
            {view.answered.map((request) => (
              <Answered key={request.id} request={request} />
            ))}
          </ul>
        </section>
      ) : null}

      {view.activity.length > 0 ? (
        <section aria-labelledby="recent-credits" className="flex flex-col gap-3">
          <h2 id="recent-credits" className="text-sm font-medium">
            {t("recent.title")}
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
  const t = useTranslations("credits.page.answered")
  const noLimit = useTranslations("credits.noLimit")("name")
  const approved = request.status === "approved"
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={approved ? "secondary" : "outline"}>{approved ? t("approved") : t("declined")}</Badge>
        {approved ? (
          <span className="text-sm font-medium">
            {request.lifted ? t("lifted", { name: noLimit }) : t("added", { count: request.credits ?? 0 })}
          </span>
        ) : null}
        {request.decidedAt ? <LocalTime iso={request.decidedAt} className="ms-auto text-xs text-muted-foreground" /> : null}
      </div>
      {request.reply ? <p className="text-sm whitespace-pre-wrap">{request.reply}</p> : null}
      <p className="text-xs whitespace-pre-wrap text-muted-foreground">{t("youAsked", { reason: request.reason })}</p>
    </li>
  )
}

/** One line of where credits went or came from. */
function Line({ line }: { line: ActivityView }) {
  const t = useTranslations("credits.page.recent")
  const tMade = useTranslations("credits.made")
  const format = useFormatter()
  let label: string
  if (line.kind === "grant") label = line.credits < 0 ? t("takenBack") : t("added")
  else if (line.kind === "refund") label = line.what ? t(`refunded.${line.what}`) : t("givenBack")
  else label = line.what ? tMade(line.what) : t("made")

  return (
    <li className="flex items-baseline gap-3 px-4 py-2 text-sm">
      <span className="min-w-0 flex-1">
        {line.count > 1 ? t("times", { label, count: line.count }) : label}
        {line.kind === "grant" && line.note ? <span className="block text-xs text-muted-foreground">{line.note}</span> : null}
      </span>
      <LocalTime iso={line.at} className="shrink-0 text-xs text-muted-foreground" />
      <span className="w-14 shrink-0 text-end text-muted-foreground tabular-nums">
        {line.counted ? (
          line.credits > 0 ? (
            `+${line.credits}`
          ) : (
            // A real minus, not the hyphen a number is written with.
            format.number(line.credits).replace("-", "−")
          )
        ) : (
          <span className="sr-only">{t("notCounted")}</span>
        )}
      </span>
    </li>
  )
}

/* The page in outline: the balance, the way to ask, and where the last credits went. */
function CreditsSkeleton() {
  const t = useTranslations("credits.page")
  return (
    <div role="status" className="flex flex-col gap-8">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-96 w-full" />
    </div>
  )
}
