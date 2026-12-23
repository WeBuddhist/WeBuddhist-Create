import type { ReactNode } from "react"
import { useTranslations } from "next-intl"

import { HooksCard, LibraryCard, PassageCard, PublishCard, ScriptCard, SkillsCard } from "@/components/home/studio-cards"
import { cn } from "@/lib/utils"

/* `id` is the feature's name in the messages (home.sections.items), where
   its title and its sentence are. */
const features: {
  id: "citations" | "story" | "skill" | "publish"
  className: string
  /** Wide cells show two cards, the second running off the trailing edge. */
  wide?: boolean
  visual: ReactNode
}[] = [
  {
    id: "citations",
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
    id: "story",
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
    id: "skill",
    className: "lg:col-span-3",
    visual: <SkillsCard className="w-full max-w-72" />,
  },
  {
    id: "publish",
    className: "lg:col-span-3",
    visual: <PublishCard className="w-full max-w-72" />,
  },
]

export function Features() {
  const t = useTranslations("home.sections")

  return (
    <section id="features" aria-labelledby="features-heading" className="border-t">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-muted-foreground">{t("eyebrow")}</p>
          <h2
            id="features-heading"
            className="mt-3 text-3xl leading-[1.15] font-heading font-semibold tracking-tight text-balance sm:text-4xl"
          >
            {t("heading")}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">{t("lede")}</p>
        </div>

        {/* Each cell is a raised card: the words first, then a window onto
            the studio floor with the tool's cards on it, cut off at the
            window's edge. The floor is a step away from the card in both
            appearances, so the cards inside always read as raised. */}
        <ul className="mt-12 grid grid-cols-1 gap-4 sm:mt-16 lg:grid-cols-6">
          {features.map((feature, index) => (
            <li key={feature.id} className={cn("flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-2", feature.className)}>
              <div className="flex flex-col gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
                <p className="text-xs text-muted-foreground tabular-nums">{String(index + 1).padStart(2, "0")}</p>
                <h3 className="text-lg font-heading font-semibold tracking-tight">{t(`items.${feature.id}.title`)}</h3>
                <p className="max-w-md text-sm leading-relaxed text-pretty text-muted-foreground">{t(`items.${feature.id}.body`)}</p>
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
