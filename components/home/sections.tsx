import type { ReactNode } from "react"

import { HooksCard, LibraryCard, PassageCard, PublishCard, ScriptCard, SkillsCard } from "@/components/home/studio-cards"
import { cn } from "@/lib/utils"

const features: {
  title: string
  body: string
  className: string
  /** Wide cells show two cards, the second running off the trailing edge. */
  wide?: boolean
  visual: ReactNode
}[] = [
  {
    title: "Citation suggestions",
    body: "Ask in plain language and get passages from the WeBuddhist library, each with its source, ready to cite.",
    className: "lg:col-span-3",
    wide: true,
    visual: (
      <>
        <LibraryCard className="w-72 shrink-0" />
        <PassageCard className="w-72 shrink-0 max-sm:hidden" />
      </>
    ),
  },
  {
    title: "Write a Buddhist story",
    body: "Turn an idea into a story: its message, its characters and its scenes, written as a script that keeps every passage it quotes cited.",
    className: "lg:col-span-3",
    wide: true,
    visual: (
      <>
        <ScriptCard className="w-72 shrink-0" />
        <HooksCard className="w-72 shrink-0 max-sm:hidden" />
      </>
    ),
  },
  {
    title: "Start from a skill",
    body: "A directory of formats made for Buddhist content, from verse explainers to guided meditations.",
    className: "lg:col-span-3",
    visual: <SkillsCard className="w-full max-w-72" />,
  },
  {
    title: "Publish everywhere",
    body: "Send one post to Instagram, Facebook, Threads, YouTube, LinkedIn and Bluesky, with a caption sized for each.",
    className: "lg:col-span-3",
    visual: <PublishCard className="w-full max-w-72" />,
  },
]

export function Features() {
  return (
    <section id="features" aria-labelledby="features-heading" className="border-t">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-muted-foreground">How it works</p>
          <h2
            id="features-heading"
            className="mt-3 text-3xl leading-[1.15] font-heading font-semibold tracking-tight text-balance sm:text-4xl"
          >
            Everything between the text and the post
          </h2>
          <p className="mt-4 text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
            Four tools share one canvas, so the source, the script and the post never drift apart.
          </p>
        </div>

        {/* Each cell is a raised card: the words first, then a window onto
            the studio floor with the tool's cards on it, cut off at the
            window's edge. The floor is a step away from the card in both
            appearances, so the cards inside always read as raised. */}
        <ul className="mt-12 grid grid-cols-1 gap-4 sm:mt-16 lg:grid-cols-6">
          {features.map((feature, index) => (
            <li key={feature.title} className={cn("flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-2", feature.className)}>
              <div className="flex flex-col gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
                <p className="text-xs text-muted-foreground tabular-nums">{String(index + 1).padStart(2, "0")}</p>
                <h3 className="text-lg font-heading font-semibold tracking-tight">{feature.title}</h3>
                <p className="max-w-md text-sm leading-relaxed text-pretty text-muted-foreground">{feature.body}</p>
              </div>
              <div aria-hidden="true" className="mt-auto h-72 overflow-hidden bg-stage">
                <div className={cn("flex h-full items-start justify-center gap-5 px-6 pt-8", feature.wide && "sm:justify-start sm:pr-0")}>
                  {feature.visual}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
