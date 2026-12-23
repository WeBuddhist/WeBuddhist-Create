import { useLocale, useTranslations } from "next-intl"

import { getPathname, Link } from "@/i18n/navigation"

import { ArrowRightIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { HeroStage } from "@/components/home/hero-stage"
import { LanguageMenu } from "@/components/language-menu"
import { Appearance } from "@/components/studio/appearance"
import { Logo } from "@/components/home/logo"
import {
  CaptionCard,
  HooksCard,
  LibraryCard,
  PassageCard,
  PublishCard,
  ScheduleCard,
  ScriptCard,
  SkillsCard,
  StoryboardCard,
} from "@/components/home/studio-cards"
import { site } from "@/lib/site"

/** `label` is the link's name in the messages (common.nav). */
const navLinks = [{ href: site.docsHref, label: "docs" }] as const

function HeroCard() {
  const t = useTranslations("home.hero")
  const tCommon = useTranslations("common")
  // The studio in this page's language: the buttons below leave with a plain
  // page load, which knows nothing of languages unless the address says.
  const studio = getPathname({ href: site.studioHref, locale: useLocale() })

  return (
    <>
      {/* The column every page of the site uses, the docs and the studio
          too (app/[locale]/docs/layout.tsx, components/studio/studio-shell.tsx), so
          the logo and the controls do not jump on the way between them.
          The gap is the docs' too; the links keep their own wider margin. */}
      <header className="mx-auto flex h-16 w-full max-w-6xl shrink-0 items-center gap-3 px-5 sm:px-8">
        <Link
          href="/"
          aria-label={tCommon("site.home", { site: site.name })}
          className="outline-offset-4 outline-primary focus-visible:outline-2"
        >
          <Logo />
        </Link>
        <nav aria-label={t("mainNav")} className="mr-3 ml-auto hidden sm:block">
          <ul className="flex items-center gap-6 text-sm text-muted-foreground">
            {navLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="outline-offset-4 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2"
                >
                  {tCommon(`nav.${link.label}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <LanguageMenu compact className="ml-auto sm:ml-0" />
        <Appearance />
        <Button
          // A plain link, so the browser loads the studio as a page and the
          // proxy decides, on a real request, whether to show sign-in first.
          render={<a href={studio} />}
          nativeButton={false}
          // On a phone the label does not fit beside the logo: the arrow
          // stands for it there, and the label stays for screen readers.
          // The width is fixed, and "Docs" in the studio has the same
          // (components/studio/studio-shell.tsx), so the appearance does not move.
          className="max-sm:size-8 max-sm:px-0 sm:w-28"
        >
          <span className="max-sm:sr-only">{tCommon("nav.openStudio")}</span>
          <ArrowRightIcon className="sm:hidden" aria-hidden />
        </Button>
      </header>

      <div className="flex flex-col items-center px-5 pt-[clamp(2rem,8svh,5.5rem)] text-center sm:px-8">
        <h1 className="max-w-4xl text-[clamp(2.25rem,7vw,4.5rem)] leading-[1.05] font-heading font-semibold tracking-tight text-balance">
          {tCommon("site.tagline")}
        </h1>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
          {tCommon("site.description")}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button render={<a href={studio} />} nativeButton={false} className="h-11 px-5 text-sm">
            {t("startCreating")}
          </Button>
          <Button variant="outline" render={<a href="#features" />} nativeButton={false} className="h-11 px-5 text-sm">
            {t("seeFeatures")}
          </Button>
        </div>
      </div>

      {/* A glimpse of the studio, fading out at the fold. */}
      <div
        aria-hidden="true"
        className="relative mt-10 min-h-0 w-full flex-1 overflow-hidden px-5 [mask-image:linear-gradient(to_bottom,black_45%,transparent)] sm:px-8"
      >
        <div className="mx-auto h-full max-w-5xl overflow-hidden rounded-t-xl border border-b-0 bg-stage">
          <div className="h-10 border-b bg-stage-card" />
          <div className="flex items-start justify-center gap-5 p-5">
            <LibraryCard className="w-72 shrink-0" />
            <ScriptCard className="w-72 shrink-0" />
            <PublishCard className="w-72 shrink-0" />
          </div>
        </div>
      </div>
    </>
  )
}

/**
 * The cards around the hero. Each wing is authored at its final on-screen size
 * and magnified by `--k`, which the stage sets to the inverse of the camera's
 * end scale. The side wings are fixed columns; the top and bottom wings match
 * the hero card's width.
 */
function Canvas() {
  return (
    <>
      <div className="absolute top-1/2 right-full flex -translate-y-1/2 items-center gap-7 pr-7 zoom-(--k)">
        <div className="flex w-72 translate-y-14 flex-col gap-7">
          <PublishCard />
          <SkillsCard />
          <ScriptCard />
        </div>
        <div className="flex w-72 flex-col gap-7">
          <PassageCard />
          <LibraryCard />
          <HooksCard />
        </div>
      </div>

      <div className="absolute top-1/2 left-full flex -translate-y-1/2 items-center gap-7 pl-7 zoom-(--k)">
        <div className="flex w-72 flex-col gap-7">
          <LibraryCard />
          <ScriptCard />
          <PublishCard />
        </div>
        <div className="flex w-72 -translate-y-14 flex-col gap-7">
          <SkillsCard />
          <ScheduleCard />
          <PassageCard />
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-full flex flex-col pb-12 zoom-(--k)">
        <StoryboardCard />
      </div>

      <div className="absolute inset-x-0 top-full flex flex-col gap-7 pt-7 zoom-(--k)">
        <ScheduleCard />
        <CaptionCard />
      </div>
    </>
  )
}

export function Hero() {
  const t = useTranslations("common.nav")

  return (
    <HeroStage canvas={<Canvas />} label={t("home")}>
      <HeroCard />
    </HeroStage>
  )
}
