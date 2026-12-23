import type { CSSProperties } from "react"
import Image, { type StaticImageData } from "next/image"
import { useLocale, useTranslations } from "next-intl"

import { getPathname, Link } from "@/i18n/navigation"

import { Button } from "@/components/ui/button"
import { FooterGlobe } from "@/components/home/footer-globe"
import { Logo } from "@/components/home/logo"
import { walkers, type Walker } from "@/components/home/procession"
import { legal, site } from "@/lib/site"
import buddha from "@/public/footer/buddha.svg"
import filmmaker from "@/public/footer/filmmaker.svg"
import monk from "@/public/footer/monk.svg"
import podcaster from "@/public/footer/podcaster.svg"
import ringLight from "@/public/footer/ring-light.svg"
import snowLion from "@/public/footer/snow-lion.svg"

/* The walkers' drawings, by name (components/home/procession.ts). */
const art: Record<Walker["name"], StaticImageData> = {
  "snow-lion": snowLion,
  podcaster,
  "ring-light": ringLight,
  filmmaker,
  monk,
  buddha,
}

const footerLink =
  "inline-flex items-center gap-1 outline-offset-4 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2"

export function Footer() {
  const t = useTranslations("home.footer")
  const tCommon = useTranslations("common")
  // The studio in this page's language, for the same reason as in the hero.
  const studio = getPathname({ href: site.studioHref, locale: useLocale() })

  return (
    <footer className="overflow-hidden border-t">
      <div className="mx-auto flex max-w-6xl flex-col items-center px-5 pt-20 text-center sm:px-8 sm:pt-28">
        <figure className="max-w-2xl">
          <blockquote className="text-2xl leading-snug font-medium tracking-tight text-balance sm:text-3xl">
            <p>{t("quote")}</p>
          </blockquote>
          <figcaption className="mt-4 text-sm text-muted-foreground">{t("attribution")}</figcaption>
        </figure>
        <Button
          // A plain link, for the same reason as in the hero: the studio has
          // to load as a page.
          render={<a href={studio} />}
          nativeButton={false}
          className="mt-8 h-11 px-5 text-sm"
        >
          {t("cta")}
        </Button>
      </div>

      {/* The procession walking over the top of the world. A picture only. */}
      <div
        aria-hidden="true"
        className="relative mt-6 h-[calc(var(--limb)+8.5rem)] select-none [--figure:calc(var(--r)*0.095)] [--limb:calc(var(--figure)*1.4)] [--r:clamp(40rem,85vw,72rem)] sm:h-[calc(var(--limb)+13rem)] sm:[--figure:calc(var(--r)*0.11)]"
      >
        <FooterGlobe />
        {/* The centre of the globe. Each walker is turned about it, then
            pushed out to the surface, so it stands square on the curve. */}
        <div className="absolute top-[calc(var(--limb)+var(--r))] left-1/2 size-0">
          {walkers.map((walker) => (
            <div
              key={walker.name}
              className="absolute top-0 left-0 size-0"
              style={{
                transform: `rotate(${walker.at}deg) translateY(calc(var(--r) * -1))`,
              }}
            >
              <Image
                src={art[walker.name]}
                alt=""
                draggable={false}
                className="absolute bottom-(--sink) left-0 size-(--size) max-w-none origin-[50%_90%] -translate-x-1/2 motion-safe:animate-walk"
                style={
                  {
                    "--size": `calc(var(--figure) * ${walker.size})`,
                    "--sink": `calc(var(--figure) * ${-walker.size * walker.sink})`,
                    animationDelay: `${walker.delay}s`,
                  } as CSSProperties
                }
              />
            </div>
          ))}
        </div>
      </div>

      <div className="relative border-t bg-background">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-6 sm:flex-row sm:items-center sm:gap-6 sm:px-8">
          <Link
            href="/"
            aria-label={tCommon("site.home", { site: site.name })}
            className="self-start outline-offset-4 outline-primary focus-visible:outline-2"
          >
            <Logo />
          </Link>
          <p className="text-sm text-muted-foreground">{tCommon("site.tagline")}</p>
          <nav aria-label={t("nav")} className="sm:ml-auto">
            <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <li>
                <a href="#features" className={footerLink}>
                  {t("features")}
                </a>
              </li>
              <li>
                <Link href={site.docsHref} className={footerLink}>
                  {tCommon("nav.docs")}
                </Link>
              </li>
              {/* The legal pages are here by name because Google's review
                  looks for the privacy policy on the home page. Each is
                  named in the page's language (common.legal). */}
              {legal.pages.map((page) => (
                <li key={page.id}>
                  <Link href={page.href} className={footerLink}>
                    {tCommon(`legal.${page.id}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  )
}
