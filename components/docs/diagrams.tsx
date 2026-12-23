import type { ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { LogoMark } from "@/components/home/logo"
import { ArrowRightIcon, CheckCircleIcon, XCircleIcon } from "@/components/icons"
import { NetworkMark } from "@/components/publish/network-mark"
import { DOCS_CONNECT_PATH, connects } from "@/components/docs/networks"
import { allRules } from "@/lib/publish/registry"
import { cn } from "@/lib/utils"
import type { Messages } from "@/messages"

/* The pictures the docs draw. They are markup, not images: the words in
   them are read, selected and translated like any others, they follow the
   light and dark appearance, and on a phone each one folds into a plain
   list. Every one stands on the studio's floor (`bg-stage`) with its
   parts as cards on it, as the home page's pictures do.

   A page uses them by name in its MDX (components/docs/mdx.tsx). */

function Figure({ caption, className, children }: { caption?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <figure className="mt-6">
      <div className={cn("rounded-lg border bg-stage", className)}>{children}</div>
      {caption ? <figcaption className="mt-2 text-sm text-pretty text-muted-foreground">{caption}</figcaption> : null}
    </figure>
  )
}

/* ---- Flow: a sign-in, hop by hop, across the two places it happens ---- */

const LANES = "sm:grid sm:grid-cols-[minmax(0,1fr)_1.75rem_minmax(0,1fr)]"

/**
 * Connecting an account goes from the studio to the network and back. This
 * draws that trip: the studio's steps down the left, the network's down the
 * right, numbered along the line between them. On a phone it is one column
 * and each step says where it happens.
 *
 * `network` is the id whose mark heads the right lane; `on` is the name on
 * the sign-in page the creator will see, which is not always the network's
 * (Instagram's is Meta, YouTube's is Google).
 */
export function Flow({ network, on, caption, children }: { network: string; on: string; caption?: ReactNode; children: ReactNode }) {
  const t = useTranslations("docs.diagrams")

  return (
    <Figure caption={caption}>
      <div aria-hidden className={cn("hidden border-b text-xs font-medium text-muted-foreground", LANES)}>
        <div className="flex items-center gap-2 px-4 py-2.5">
          <LogoMark className="size-4" />
          {t("inStudio")}
        </div>
        <div />
        <div className="flex items-center gap-2 px-4 py-2.5">
          <NetworkMark network={network} className="size-4" />
          {t("onNetwork", { name: on })}
        </div>
      </div>
      <ol
        className={cn(
          "relative flex flex-col gap-3 p-4 [counter-reset:hop] sm:gap-y-4 sm:py-6",
          // The line the numbers sit on: down the left on a phone, down the middle otherwise.
          "before:absolute before:inset-y-4 before:left-[calc(1.875rem-0.5px)] before:w-px before:bg-border sm:before:inset-y-6 sm:before:left-[calc(50%-0.5px)]",
          LANES,
        )}
      >
        {children}
      </ol>
    </Figure>
  )
}

/** One step of a Flow. `at` is "studio", or the name of the other side as its Flow gives it (`on`). */
export function Hop({ at, title, children }: { at: string; title: string; children?: ReactNode }) {
  const t = useTranslations("docs.diagrams")
  const studio = at === "studio"

  return (
    <li className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 [counter-increment:hop] sm:col-span-3 sm:grid-cols-subgrid sm:gap-x-0">
      <span
        aria-hidden
        className="relative z-10 flex size-7 items-center justify-center rounded-md border bg-background text-xs font-medium tabular-nums before:content-[counter(hop)] sm:col-start-2 sm:row-start-1"
      />
      <div
        className={cn(
          "relative rounded-lg border bg-stage-card p-3 sm:row-start-1",
          // The tick from the number to its card.
          "sm:after:absolute sm:after:top-3.5 sm:after:h-px sm:after:w-4 sm:after:bg-border",
          studio ? "sm:col-start-1 sm:mr-4 sm:after:-right-4" : "sm:col-start-3 sm:ml-4 sm:after:-left-4",
        )}
      >
        {/* Where the step happens. Beside each other the lanes say it; a
            screen reader and a phone are told in words. */}
        <p className="text-xs text-muted-foreground sm:sr-only">{studio ? t("inStudio") : t("onNetwork", { name: at })}</p>
        <p className="text-sm font-medium">{title}</p>
        {children ? (
          <div className="mt-1 text-sm leading-normal text-pretty text-muted-foreground [&_p]:mt-0 [&_p]:text-sm">{children}</div>
        ) : null}
      </div>
    </li>
  )
}

/* ---- Fits: what can be connected and what cannot ---- */

/** Tiles side by side, one per kind of account (or password): each says whether it can be connected. */
export function Fits({ children }: { children: ReactNode }) {
  return <ul className="mt-6 grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">{children}</ul>
}

/** One tile of Fits. `ok` marks what works; the rest is drawn as set aside. `status` replaces the words beside the mark. */
export function Fit({ ok = false, status, title, children }: { ok?: boolean; status?: string; title: string; children?: ReactNode }) {
  const t = useTranslations("docs.diagrams")
  const Mark = ok ? CheckCircleIcon : XCircleIcon

  return (
    <li className={cn("flex flex-col gap-1 rounded-lg border p-4", ok ? "bg-card" : "border-dashed bg-muted/40")}>
      {/* The mark and the words say the same thing: neither colour nor shape is left to say it alone. */}
      <p className={cn("flex items-center gap-1.5 text-xs font-medium", ok ? "text-foreground" : "text-muted-foreground")}>
        <Mark aria-hidden className="size-4 shrink-0" />
        {status ?? (ok ? t("canConnect") : t("cannotConnect"))}
      </p>
      <p className={cn("mt-1 font-medium", !ok && "text-muted-foreground")}>{title}</p>
      {children ? (
        <div className="text-sm leading-normal text-pretty text-muted-foreground [&_p]:mt-0 [&_p]:text-sm">{children}</div>
      ) : null}
    </li>
  )
}

/* ---- Networks: one post, fanning out to every network ---- */

const ROW = 56 // a row's height (h-14), in px
const GAP = 8 // between rows (gap-2)

/**
 * The whole of publishing in one picture: a post written once on the left,
 * a line to each network on the right, and beside each network's name what
 * it is the studio connects to there. Each row leads to that network's page.
 * The networks are the studio's own list, so a new one appears here.
 */
export function Networks({ caption }: { caption?: ReactNode }) {
  const t = useTranslations("docs")
  const height = allRules.length * ROW + (allRules.length - 1) * GAP
  const middle = height / 2
  // What the studio connects to on a network, in the page's language. A
  // network the messages do not have yet keeps its English line.
  const connectsTo = (id: string) => {
    const key = `networks.${id as keyof Messages["docs"]["networks"]}` as const
    return t.has(key) ? t(key) : connects[id]
  }

  return (
    <Figure caption={caption} className="p-4 sm:grid sm:grid-cols-[minmax(0,13rem)_3.5rem_minmax(0,1fr)] sm:items-center sm:p-6">
      <div className="flex items-center gap-3 rounded-lg border bg-stage-card p-3 max-sm:mb-3">
        <LogoMark className="size-8" />
        <p className="text-sm leading-snug">
          <span className="block font-medium">{t("diagrams.onePost")}</span>
          <span className="block text-muted-foreground">{t("diagrams.writtenInStudio")}</span>
        </p>
      </div>

      {/* The fan. It is stretched to the rows' height, which is fixed, so
          each line ends at the middle of its row. */}
      <svg
        aria-hidden
        viewBox={`0 0 56 ${height}`}
        preserveAspectRatio="none"
        className="hidden w-full fill-none stroke-muted-foreground/40 sm:block"
        style={{ height }}
      >
        {allRules.map((rules, index) => {
          const y = ROW / 2 + index * (ROW + GAP)
          return <path key={rules.id} d={`M0 ${middle}C28 ${middle} 28 ${y} 56 ${y}`} vectorEffect="non-scaling-stroke" />
        })}
      </svg>

      <ul className="flex flex-col gap-2">
        {allRules.map((rules) => {
          const line = connectsTo(rules.id)
          return (
            <li key={rules.id}>
              <Link
                prefetch
                href={`${DOCS_CONNECT_PATH}/${rules.id}`}
                className="group flex min-h-14 items-center gap-3 rounded-lg border bg-stage-card px-3 py-2 -outline-offset-2 outline-primary transition-colors duration-150 hover:bg-background focus-visible:outline-2 sm:h-14 sm:py-0"
              >
                <NetworkMark network={rules.id} className="size-5" />
                <span className="flex min-w-0 flex-1 flex-col text-sm leading-snug">
                  <span className="font-medium">{rules.name}</span>
                  {line ? <span className="text-xs leading-tight text-pretty text-muted-foreground sm:line-clamp-2">{line}</span> : null}
                </span>
                <ArrowRightIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-foreground"
                />
              </Link>
            </li>
          )
        })}
      </ul>
    </Figure>
  )
}
