import Image from "next/image"
import { useTranslations } from "next-intl"
import type { CSSProperties, ReactNode } from "react"

import type { Icon } from "@/components/icons"
import { hidden } from "@/components/studio/hidden"
import { papers } from "@/components/studio/tool-cards"

/* What a tool does, for a creator who has not used it yet: three steps on
   the tool's own sheet of paper, with its drawing from the studio's home
   page (components/studio/tool-cards.tsx). It stands where the tool's
   work will stand, as its empty state, and goes once there is work to
   show instead. Under the steps there may be the way to begin, where the
   page has no other. */

export type Step = { icon: Icon; title: string; line: string }

export function HowItWorks({
  tool,
  id,
  heading,
  steps,
  children,
}: {
  /** Whose paper and drawing: a tool's id in `papers`. */
  tool: keyof typeof papers
  /** The heading's id, so the section is named by it. */
  id: string
  heading: string
  steps: Step[]
  /** The way to begin, under the steps. */
  children?: ReactNode
}) {
  const t = useTranslations("studio.howItWorks")
  const paper = papers[tool]
  return (
    <section
      aria-labelledby={id}
      style={{ "--paper": paper.light, "--paper-dark": paper.dark } as CSSProperties}
      className="@container rounded-2xl bg-(--paper) p-5 dark:bg-(--paper-dark)"
    >
      <div className="flex flex-col gap-5 @3xl:flex-row @3xl:items-center @3xl:gap-8">
        {/* Decoration: the words beside it say everything. */}
        <span aria-hidden className="relative block aspect-[4/3] w-36 shrink-0 @3xl:w-48">
          <Image src={paper.picture} alt="" fill sizes="12rem" className="object-contain" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <h2 id={id} className="font-heading text-lg font-semibold tracking-tight text-balance">
            {heading}
          </h2>
          <ol className="grid gap-4 @xl:grid-cols-3 @xl:gap-6">
            {steps.map((step, index) => (
              <li key={step.title} className="flex gap-3 @xl:flex-col @xl:gap-2">
                <step.icon aria-hidden className="mt-0.5 size-5 shrink-0" />
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-sm font-medium">{t.rich("step", { number: index + 1, title: step.title, hidden })}</p>
                  <p className="text-xs/relaxed text-pretty text-muted-foreground">{step.line}</p>
                </div>
              </li>
            ))}
          </ol>
          {children ? <div className="flex flex-wrap gap-2 pt-1">{children}</div> : null}
        </div>
      </div>
    </section>
  )
}
