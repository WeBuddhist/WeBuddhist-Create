import type { ComponentProps, ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import type { MDXComponents } from "mdx/types"

import { Fit, Fits, Flow, Hop, Networks } from "@/components/docs/diagrams"
import { Limits } from "@/components/docs/limits"
import { ArrowRightIcon, ArrowSquareOutIcon, CaretRightIcon, InfoIcon, WarningCircleIcon, WarningIcon } from "@/components/icons"
import { NetworkMark } from "@/components/publish/network-mark"
import type { ConnectProblem } from "@/lib/publish/connect-problems"
import { cn } from "@/lib/utils"

/* What a docs page is made of. A page is written in Markdown
   (content/docs); each kind of thing Markdown makes, a heading, a
   paragraph, a list, a table, is drawn by the component for it below, so
   no page carries styling of its own and all of them read alike. The
   components after those are the ones a page asks for by name: a note,
   numbered steps, a path through someone else's menus, and the diagrams
   (components/docs/diagrams.tsx).

   Spacing is each block's top margin, dropped where the block comes first
   in its container, so the same paragraph sits right on the page, in a
   step and in a note. */

const focus = "outline-offset-4 outline-primary focus-visible:outline-2"

const textLink = cn(
  "font-medium break-words underline decoration-muted-foreground/70 underline-offset-4 transition-colors duration-150 hover:decoration-foreground",
  focus,
)

/** A heading that can be linked to: its text is the link to itself. The id comes from Fumadocs. */
function heading(Tag: "h2" | "h3" | "h4", className: string) {
  return function Heading({ id, children, ...props }: ComponentProps<"h2">) {
    return (
      <Tag id={id} className={cn("scroll-mt-24 font-heading font-semibold text-balance first:mt-0", className)} {...props}>
        {id ? (
          <a href={`#${id}`} className={cn("group", focus)}>
            {children}
            <span
              aria-hidden
              className="ml-2 font-normal text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              #
            </span>
          </a>
        ) : (
          children
        )}
      </Tag>
    )
  }
}

/** A link in the text. Another docs page is a client-side visit; the studio
    is loaded as a page, so the proxy can ask for a sign-in first; anywhere
    else opens beside the docs, since the reader is following steps here. */
function Anchor({ href = "", children, className, ...props }: ComponentProps<"a">) {
  const t = useTranslations("docs.mdx")
  if (/^https?:\/\//.test(href)) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={cn(textLink, className)} {...props}>
        {children}
        <ArrowSquareOutIcon aria-hidden className="ml-0.5 inline size-[0.9em] align-[-0.1em] text-muted-foreground" />
        <span className="sr-only"> {t("newTab")}</span>
      </a>
    )
  }
  if (href.startsWith("/docs")) {
    return (
      <Link prefetch href={href} className={cn(textLink, className)} {...props}>
        {children}
      </Link>
    )
  }
  return (
    <a href={href} className={cn(textLink, className)} {...props}>
      {children}
    </a>
  )
}

/** A table scrolls sideways inside its own frame where it is wider than the
    page; what scrolls can be reached and scrolled from the keyboard, and
    fades at the side that has more. The frame is a box of its own, so its
    border and the outline of focus stay whole. */
function Table({ className, ...props }: ComponentProps<"table">) {
  const t = useTranslations("docs.mdx")

  return (
    <div className="mt-6 overflow-hidden rounded-lg border -outline-offset-2 outline-primary first:mt-0 has-[>:focus-visible]:outline-2">
      <div role="region" aria-label={t("table")} tabIndex={0} className="scroll-fade-x overflow-x-auto outline-none">
        <table className={cn("w-full min-w-[32rem] border-collapse text-left text-sm", className)} {...props} />
      </div>
    </div>
  )
}

/* ---- Asked for by name ---- */

/** Something to know before going on. `warning` is for what would cost the reader something if missed. */
export function Callout({ type = "note", title, children }: { type?: "note" | "warning"; title?: string; children: ReactNode }) {
  const Mark = type === "warning" ? WarningIcon : InfoIcon
  return (
    <aside
      className={cn(
        "mt-6 flex gap-3 rounded-none border bg-muted/40 p-4 first:mt-0",
        type === "warning" && "border-l-2 border-l-foreground",
      )}
    >
      <Mark aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1 text-[0.9375rem]">
        {title ? <p className="font-medium">{title}</p> : null}
        <div className={cn("text-muted-foreground [&_p]:text-[0.9375rem] [&_strong]:text-foreground", title && "mt-1")}>{children}</div>
      </div>
    </aside>
  )
}

/** Things to do in order, numbered down a line. */
export function Steps({ children }: { children: ReactNode }) {
  return (
    // Safari drops a list's meaning when its markers are taken away; the role puts it back.
    <ol role="list" className="mt-6 flex flex-col [counter-reset:step] first:mt-0">
      {children}
    </ol>
  )
}

export function Step({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <li className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-4 pb-8 [counter-increment:step] before:absolute before:top-7 before:bottom-0 before:left-[calc(0.875rem-0.5px)] before:w-px before:bg-border last:pb-0 last:before:hidden">
      <span
        aria-hidden
        className="flex size-7 items-center justify-center rounded-md border bg-background text-xs font-medium tabular-nums before:content-[counter(step)]"
      />
      <div className="min-w-0 pt-0.5">
        <h3 className="font-heading leading-snug font-semibold">{title}</h3>
        {children ? <div className="mt-2">{children}</div> : null}
      </div>
    </li>
  )
}

/** A way through someone else's menus, one name after another:
    `<Path steps="Settings > Privacy and security > App passwords" />`. */
export function Path({ steps }: { steps: string }) {
  const t = useTranslations("docs.mdx")
  const names = steps.split(">").map((name) => name.trim())

  return (
    <p className="mt-4 flex flex-wrap items-center gap-x-1 gap-y-1.5 text-sm first:mt-0">
      {names.map((name, index) => (
        <span key={index} className="flex items-center gap-1">
          {index > 0 ? (
            <>
              <CaretRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="sr-only">{t("then")}</span>
            </>
          ) : null}
          <span className="rounded-sm border bg-muted/40 px-2 py-0.5 font-medium">{name}</span>
        </span>
      ))}
    </p>
  )
}

/** What the studio says when connecting fails, drawn as the Accounts page
    draws it. By `code` the words are the studio's own
    (lib/publish/connect-problems.ts); otherwise they are the children. */
export function Message({ code, children }: { code?: ConnectProblem; children?: ReactNode }) {
  const t = useTranslations("docs.mdx")
  // The same words the Accounts page shows, in the page's language (publish.connectProblems).
  const problems = useTranslations("publish.connectProblems")

  return (
    <div className="mt-4 flex gap-2 rounded-lg border bg-card px-3 py-2.5 text-sm text-destructive first:mt-0">
      <WarningCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        <p className="font-medium">
          <span className="sr-only">{t("studioSays")} </span>
          {t("notConnected")}
        </p>
        <p className="leading-normal text-pretty text-destructive/90">{code ? problems(code) : children}</p>
      </div>
    </div>
  )
}

/** Tiles that lead to other pages. */
export function Cards({ children }: { children: ReactNode }) {
  return <ul className="mt-6 grid gap-3 first:mt-0 sm:grid-cols-2">{children}</ul>
}

export function Card({ href, title, network, children }: { href: string; title: string; network?: string; children?: ReactNode }) {
  return (
    <li className="flex">
      <Link
        prefetch
        href={href}
        className="group flex flex-1 flex-col gap-1 rounded-lg border p-4 -outline-offset-2 outline-primary transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-2"
      >
        <span className="flex items-center gap-2 font-medium">
          {network ? <NetworkMark network={network} className="size-4" /> : null}
          {title}
          <ArrowRightIcon
            aria-hidden
            className="ml-auto size-4 shrink-0 text-muted-foreground transition-colors duration-150 group-hover:text-foreground"
          />
        </span>
        {children ? <span className="text-sm leading-normal text-pretty text-muted-foreground">{children}</span> : null}
      </Link>
    </li>
  )
}

export const mdxComponents: MDXComponents = {
  h2: heading("h2", "mt-12 text-2xl leading-snug tracking-tight"),
  h3: heading("h3", "mt-8 text-lg leading-snug"),
  h4: heading("h4", "mt-6 text-base leading-snug"),
  p: ({ className, ...props }) => <p className={cn("mt-4 leading-relaxed text-pretty first:mt-0", className)} {...props} />,
  a: Anchor,
  ul: ({ className, ...props }) => <ul className={cn("mt-4 list-disc pl-5 first:mt-0", className)} {...props} />,
  ol: ({ className, ...props }) => <ol className={cn("mt-4 list-decimal pl-5 first:mt-0", className)} {...props} />,
  li: ({ className, ...props }) => <li className={cn("mt-2 pl-1 leading-relaxed", className)} {...props} />,
  strong: ({ className, ...props }) => <strong className={cn("font-semibold", className)} {...props} />,
  hr: () => <hr className="mt-12" />,
  table: Table,
  th: ({ className, ...props }) => <th className={cn("border-b bg-muted/50 px-3 py-2 align-bottom font-medium", className)} {...props} />,
  td: ({ className, ...props }) => (
    <td className={cn("border-b px-3 py-2.5 align-top leading-normal [tr:last-child>&]:border-b-0", className)} {...props} />
  ),
  code: ({ className, ...props }) => (
    <code className={cn("rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.875em]", className)} {...props} />
  ),
  Callout,
  Steps,
  Step,
  Path,
  Message,
  Cards,
  Card,
  Flow,
  Hop,
  Fits,
  Fit,
  Networks,
  Limits,
}
