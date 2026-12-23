import type { ComponentType, ReactNode } from "react"
import Image from "next/image"
import { useTranslations } from "next-intl"

import { LogoMark } from "@/components/home/logo"
import {
  ArticleIcon,
  CalendarBlankIcon,
  CheckIcon,
  ClockIcon,
  CompassIcon,
  FacebookLogoIcon,
  FilmStripIcon,
  InstagramLogoIcon,
  LifebuoyIcon,
  LightningIcon,
  LinkedinLogoIcon,
  MagnifyingGlassIcon,
  PaperPlaneTiltIcon,
  QuotesIcon,
  TextAlignLeftIcon,
  ThreadsLogoIcon,
  YoutubeLogoIcon,
  type Icon,
} from "@/components/icons"
import { BrandMark } from "@/components/publish/network-brand"
import { cn } from "@/lib/utils"
import monastery from "@/public/home/monastery.webp"

/**
 * Static pictures of the studio's tools, drawn in markup so they stay sharp at
 * any zoom. They are illustrations only: every place that renders them hides
 * them from assistive technology and describes the feature in real text.
 *
 * What the studio itself would say (a card's name, a count, a button) and
 * what a creator would type or be written (a question, a script, a caption)
 * are in the page's language (home.studioCards). What the library holds is
 * not: a text's name, its author and its lines read here as the library
 * gives them, and the Tibetan is the Tibetan.
 */

type CardProps = { className?: string }

function MockCard({
  icon: Glyph,
  label,
  meta,
  className,
  children,
}: {
  icon: ComponentType<{ className?: string }>
  label: string
  meta?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn("flex flex-col overflow-hidden rounded-lg border bg-stage-card text-xs text-card-foreground", className)}>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3">
        <Glyph className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="font-medium">{label}</span>
        {meta ? <span className="ml-auto truncate pl-2 text-muted-foreground">{meta}</span> : null}
      </div>
      {children}
    </div>
  )
}

/** The library's own, in no language but its own (see above). */
const VERSE = "Whatever joy there is in this world comes from wishing others to be happy."

const passages = [
  {
    title: "Bodhicaryāvatāra 8.129",
    source: "Śāntideva",
    summary: "All the joy in the world comes from wishing others happy.",
  },
  {
    title: "Thirty-Seven Practices, verse 11",
    source: "Tokmé Zangpo",
    summary: "Suffering follows from wanting happiness for oneself alone.",
  },
  {
    title: "Eight Verses for Training the Mind",
    source: "Langri Thangpa",
    summary: "Holding others as dearer than oneself.",
  },
]

/** The library is WeBuddhist's own, so its card wears the brand mark in colour. */
function LibraryMark({ className }: { className?: string }) {
  return <LogoMark className={cn(className, "size-4 text-primary")} />
}

export function LibraryCard({ className }: CardProps) {
  const t = useTranslations("home.studioCards.library")
  return (
    <MockCard icon={LibraryMark} label={t("label")} meta={t("meta", { count: passages.length })} className={className}>
      <div className="flex flex-col gap-2 p-3">
        <div className="flex h-8 items-center gap-2 rounded-md border px-2.5">
          <MagnifyingGlassIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{t("query")}</span>
        </div>
        <div className="flex flex-col">
          {passages.map((passage, index) => (
            <div
              key={passage.title}
              className={cn(
                "flex flex-col gap-0.5 border-l-2 border-transparent py-2 pr-1 pl-2.5",
                index === 0 && "border-primary bg-primary/5",
              )}
            >
              <span className="font-medium">{passage.title}</span>
              <span className="text-muted-foreground">{passage.source}</span>
              <span className="mt-1 leading-normal">{passage.summary}</span>
            </div>
          ))}
        </div>
      </div>
    </MockCard>
  )
}

export function PassageCard({ className }: CardProps) {
  const t = useTranslations("home.studioCards.passage")
  return (
    <MockCard icon={QuotesIcon} label={t("label")} meta={t("meta")} className={className}>
      <div className="flex flex-col gap-2.5 p-3">
        <p lang="bo" className="text-sm leading-[1.9]">
          འཇིག་རྟེན་བདེ་བ་ཇི་སྙེད་པ། །
          <br />
          དེ་ཀུན་གཞན་བདེ་འདོད་ལས་བྱུང་། །
        </p>
        <p className="leading-normal">{VERSE}</p>
        <p className="text-muted-foreground">Bodhicaryāvatāra 8.129 · Śāntideva</p>
      </div>
    </MockCard>
  )
}

/* The script's parts, by their names in the messages
   (home.studioCards.script.beats). The verse is the one part the script
   did not write: it is quoted from the library, and cited. */
const scriptBeats = [
  { id: "hook", time: "0:00" },
  { id: "verse", time: "0:08" },
  { id: "reflection", time: "0:22" },
  { id: "close", time: "0:48" },
] as const

export function ScriptCard({ className }: CardProps) {
  const t = useTranslations("home.studioCards.script")
  return (
    <MockCard icon={ArticleIcon} label={t("label")} meta={t("meta")} className={className}>
      <div className="flex flex-col gap-3 p-3">
        <p className="text-sm font-medium">{t("title")}</p>
        <div className="flex flex-col gap-2.5">
          {scriptBeats.map((beat) => (
            <div key={beat.id} className="flex flex-col gap-0.5">
              <div className="flex items-baseline justify-between text-muted-foreground">
                <span className="tracking-[0.05em] uppercase">{t(`beats.${beat.id}.label`)}</span>
                <span className="tabular-nums">{beat.time}</span>
              </div>
              <p className="leading-normal">
                {beat.id === "verse" ? `“${VERSE}”` : t(`beats.${beat.id}.text`)}
                {beat.id === "verse" ? <span className="ml-1 bg-primary/10 px-1 font-medium text-primary">1</span> : null}
              </p>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t pt-2.5 text-muted-foreground">
          <span>1 · Bodhicaryāvatāra 8.129</span>
          <span className="tabular-nums">{t("words", { count: 148 })}</span>
        </div>
      </div>
    </MockCard>
  )
}

/** The openings on offer, by their names in the messages (home.studioCards.hooks.items). */
const hooks = ["chasing", "fastest", "old"] as const

export function HooksCard({ className }: CardProps) {
  const t = useTranslations("home.studioCards.hooks")
  return (
    <MockCard icon={TextAlignLeftIcon} label={t("label")} meta="3" className={className}>
      <div className="flex flex-col gap-1.5 p-3">
        {hooks.map((hook, index) => (
          <div
            key={hook}
            className={cn(
              "flex items-start gap-2 rounded-md border px-2.5 py-2 leading-normal",
              index === 0 && "border-primary bg-primary/5",
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-xs border",
                index === 0 && "border-primary bg-primary text-primary-foreground",
              )}
            >
              {index === 0 ? <CheckIcon className="size-2.5" /> : null}
            </span>
            <span>{t(`items.${hook}`)}</span>
          </div>
        ))}
      </div>
    </MockCard>
  )
}

/** `id` is the skill's name in the messages (home.studioCards.skills.items). */
const skills: { icon: Icon; id: "verseExplainer" | "everydayProblem" | "guidedMeditation" | "holyDay" }[] = [
  { icon: QuotesIcon, id: "verseExplainer" },
  { icon: LifebuoyIcon, id: "everydayProblem" },
  { icon: CompassIcon, id: "guidedMeditation" },
  { icon: CalendarBlankIcon, id: "holyDay" },
]

export function SkillsCard({ className }: CardProps) {
  const t = useTranslations("home.studioCards.skills")
  return (
    <MockCard icon={LightningIcon} label={t("label")} meta={t("meta")} className={className}>
      <div className="flex flex-col p-1.5">
        {skills.map((skill, index) => (
          <div key={skill.id} className={cn("flex items-center gap-2.5 px-1.5 py-2", index === 0 && "bg-primary/5")}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md border">
              <skill.icon className="size-4" />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate font-medium">{t(`items.${skill.id}.name`)}</span>
              <span className="truncate text-muted-foreground">{t(`items.${skill.id}.detail`)}</span>
            </span>
          </div>
        ))}
      </div>
    </MockCard>
  )
}

/* The storyboard's frame: a scene of the script, as the one finished
   picture among the drawn cards. */
export function StoryboardCard({ className }: CardProps) {
  const t = useTranslations("home.studioCards.storyboard")
  return (
    <MockCard icon={FilmStripIcon} label={t("label")} meta={t("meta", { current: 3, total: 5 })} className={className}>
      <Image src={monastery} alt="" sizes="320px" draggable={false} className="w-full" />
    </MockCard>
  )
}

/* A channel is ready to go now, or waiting for the time it was given
   (home.studioCards.publish has the words for both). */
const channels: { network: string; icon: Icon; name: string; ready: boolean }[] = [
  { network: "youtube", icon: YoutubeLogoIcon, name: "YouTube", ready: true },
  { network: "instagram", icon: InstagramLogoIcon, name: "Instagram", ready: true },
  { network: "facebook", icon: FacebookLogoIcon, name: "Facebook", ready: true },
  { network: "threads", icon: ThreadsLogoIcon, name: "Threads", ready: false },
  { network: "linkedin", icon: LinkedinLogoIcon, name: "LinkedIn", ready: false },
]

export function PublishCard({ className }: CardProps) {
  const t = useTranslations("home.studioCards.publish")
  return (
    <MockCard icon={PaperPlaneTiltIcon} label={t("label")} meta={t("meta", { count: channels.length })} className={className}>
      <div className="flex flex-col gap-2 p-3">
        <div className="flex flex-col">
          {channels.map((channel) => (
            <div key={channel.name} className="flex h-8 items-center gap-2.5">
              <BrandMark network={channel.network} icon={channel.icon} className="size-4 shrink-0" />
              <span className="font-medium">{channel.name}</span>
              <span className="ml-auto flex items-center gap-1 text-muted-foreground tabular-nums">
                {channel.ready ? <CheckIcon className="size-3 text-primary" /> : <ClockIcon className="size-3" />}
                {channel.ready ? t("ready") : t("scheduled")}
              </span>
            </div>
          ))}
        </div>
        <div className="flex h-8 items-center justify-center bg-primary font-medium text-primary-foreground">
          {t("action", { count: channels.length })}
        </div>
      </div>
    </MockCard>
  )
}

export function CaptionCard({ className }: CardProps) {
  const t = useTranslations("home.studioCards.caption")
  return (
    <MockCard icon={InstagramLogoIcon} label={t("label")} meta="Instagram" className={className}>
      <div className="flex flex-col gap-2.5 p-3">
        <p className="leading-normal">{t("text")}</p>
        <p className="leading-normal text-primary">{t("tags")}</p>
        <div className="flex items-center justify-between border-t pt-2.5 text-muted-foreground">
          <span>{t("sized")}</span>
          <span className="tabular-nums">142 / 2,200</span>
        </div>
      </div>
    </MockCard>
  )
}

/** `day` is the day's name in the messages (home.studioCards.schedule.days). */
const week: { day: "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"; posts: number; today?: boolean }[] = [
  { day: "mon", posts: 1 },
  { day: "tue", posts: 2, today: true },
  { day: "wed", posts: 0 },
  { day: "thu", posts: 1 },
  { day: "fri", posts: 1 },
  { day: "sat", posts: 0 },
  { day: "sun", posts: 2 },
]

export function ScheduleCard({ className }: CardProps) {
  const t = useTranslations("home.studioCards.schedule")
  return (
    <MockCard icon={CalendarBlankIcon} label={t("label")} meta={t("meta")} className={className}>
      <div className="grid grid-cols-7 gap-px bg-border">
        {week.map((slot) => (
          <div key={slot.day} className="flex min-h-20 flex-col gap-1.5 bg-stage-card p-2">
            <span className={cn("text-muted-foreground", slot.today && "font-medium text-primary")}>{t(`days.${slot.day}`)}</span>
            {Array.from({ length: slot.posts }, (_, index) => (
              <span key={index} className={cn("h-1.5", index === 0 ? "bg-primary" : "bg-primary/35")} />
            ))}
          </div>
        ))}
      </div>
    </MockCard>
  )
}
