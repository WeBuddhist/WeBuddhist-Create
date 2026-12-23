"use client"

import { Suspense, type ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import { usePathname } from "@/i18n/navigation"

import { LogoMark } from "@/components/home/logo"
import { ArrowUpRightIcon, FileTextIcon, HouseIcon, type Icon } from "@/components/icons"
import { LanguageMenu } from "@/components/language-menu"
import { Appearance } from "@/components/studio/appearance"
import { CreditsRows, CurrentCreditsRows } from "@/components/studio/credits-rows"
import { hidden } from "@/components/studio/hidden"
import { placeWords, studioTools, toolWords, type StudioBadge, type StudioPlace } from "@/components/studio/tools"
import { site } from "@/lib/site"
import { cn } from "@/lib/utils"

/* The studio's way around, down its left side. From the top: the name,
   which leads home; Home; then each tool that is built, its name over its
   own pages, in the order a piece of work moves through them; the tools
   still to come, dimmed; and at the foot the creator's credits
   (components/studio/credits-rows.tsx), the docs, the appearance and who
   is signed in, whose card opens the way out
   (components/studio/account-menu.tsx).

   The shell stands it on the left from `lg` up, and puts it in a drawer
   behind a menu button below that (components/studio/studio-shell.tsx).
   `onNavigate` is for the drawer, to close it once a link is followed.

   The page you are on has the tint and its icon filled. Which page that is
   comes from the URL, which under Cache Components is not known while the
   shell is prerendered for a page with a dynamic segment, so that read sits
   behind its own boundary; the fallback is the same links with nothing
   marked. */

type Props = {
  /** Who is signed in, rendered on the server behind its own boundary. */
  account: ReactNode
  onNavigate?: () => void
}

export function StudioSidebar({ account, onNavigate }: Props) {
  const t = useTranslations("common")
  return (
    <div className="flex h-full min-h-0 flex-col text-sidebar-foreground">
      <div className="flex h-14 shrink-0 items-center px-5 lg:h-16">
        <Link
          href={site.studioHref}
          onClick={onNavigate}
          className="flex items-center gap-2.5 text-sm font-semibold outline-offset-4 outline-primary focus-visible:outline-2"
        >
          <LogoMark className="size-7" />
          {site.name}
        </Link>
      </div>

      {/* Scrolls on its own when a short screen cannot hold every link, so the foot stays in view. */}
      <div className="min-h-0 flex-1 scroll-fade-y overflow-y-auto overscroll-contain px-3 pt-2 pb-6">
        <Suspense fallback={<StudioSidebarLinks pathname={null} onNavigate={onNavigate} />}>
          <CurrentStudioSidebarLinks onNavigate={onNavigate} />
        </Suspense>
      </div>

      <div className="flex shrink-0 flex-col gap-1 border-t border-sidebar-border p-3">
        {/* Which of these the page is comes from the URL, so it waits behind a boundary as the links above do. */}
        <Suspense fallback={<CreditsRows row={row} pathname={null} onNavigate={onNavigate} />}>
          <CurrentCreditsRows row={row} onNavigate={onNavigate} />
        </Suspense>
        <Link href={site.docsHref} onClick={onNavigate} className={row}>
          <FileTextIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          {t("nav.docs")}
          {/* The docs have their own layout, away from the studio's: the arrow says the link leaves this frame. */}
          <ArrowUpRightIcon
            aria-hidden
            className="ms-auto size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-hover/row:translate-x-0.5 group-hover/row:-translate-y-0.5"
          />
        </Link>
        <div className="flex h-9 items-center justify-between gap-3 ps-2.5 text-sm text-sidebar-foreground/80">
          <span aria-hidden>{t("appearance.label")}</span>
          <Appearance />
        </div>
        {/* The row's own word names it, so the menu's button shows only the language. */}
        <div className="flex h-9 items-center justify-between gap-3 ps-2.5 text-sm text-sidebar-foreground/80">
          <span aria-hidden>{t("language.label")}</span>
          <LanguageMenu side="top" className="-me-1" />
        </div>
        <div className="pt-2">{account}</div>
      </div>
    </div>
  )
}

function CurrentStudioSidebarLinks({ onNavigate }: { onNavigate?: () => void }) {
  return <StudioSidebarLinks pathname={usePathname()} onNavigate={onNavigate} />
}

/** Which of a tool's own pages an address is on, if any: the last that fits, so a page under a later one is not taken for an earlier one whose address begins it. */
export function currentPlace(places: StudioPlace[], pathname: string | null) {
  return places.findLast((place) => pathname === place.href || (!place.exact && Boolean(pathname?.startsWith(`${place.href}/`))))
}

const row =
  "group/row flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm text-sidebar-foreground/80 -outline-offset-2 outline-primary transition-colors duration-150 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-2 aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-foreground"

function SidebarLink({
  href,
  icon: Glyph,
  current,
  onNavigate,
  badge,
  children,
}: {
  href: string
  icon: Icon
  current: boolean
  onNavigate?: () => void
  badge?: StudioBadge
  children: ReactNode
}) {
  const t = useTranslations("studio.badges")
  return (
    <Link href={href} onClick={onNavigate} aria-current={current ? "page" : undefined} className={row}>
      <Glyph
        aria-hidden
        className={cn("size-4 shrink-0", current ? "text-primary" : "text-muted-foreground group-hover/row:text-sidebar-foreground")}
      />
      <span className="truncate">{children}</span>
      {badge ? (
        <span className="ms-auto bg-primary/10 px-1.5 py-px text-[0.6875rem] leading-4 font-medium text-primary">
          {t.rich(badge, { hidden })}
        </span>
      ) : null}
    </Link>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-1">
      <h2 className="px-2.5 pb-0.5 text-xs font-medium text-muted-foreground">{label}</h2>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </li>
  )
}

export function StudioSidebarLinks({ pathname, onNavigate }: { pathname: string | null; onNavigate?: () => void }) {
  const t = useTranslations("studio.sidebar")
  const tCommon = useTranslations("common.nav")
  const tTools = useTranslations("studio.tools")
  const built = studioTools.filter((tool) => tool.href)
  const coming = studioTools.filter((tool) => !tool.href)

  return (
    <nav aria-label={t("label")}>
      <ul className="flex flex-col gap-6">
        <li>
          <SidebarLink href={site.studioHref} icon={HouseIcon} current={pathname === site.studioHref} onNavigate={onNavigate}>
            {tCommon("home")}
          </SidebarLink>
        </li>

        {built.map((tool) => {
          const here = currentPlace(tool.places ?? [], pathname)
          return (
            <Group key={tool.id} label={toolWords(tTools, tool).name}>
              {(tool.places ?? []).map((place) => (
                <li key={place.href}>
                  <SidebarLink href={place.href} icon={place.icon} current={place === here} onNavigate={onNavigate} badge={place.badge}>
                    {placeWords(tTools, tool, place).name}
                  </SidebarLink>
                </li>
              ))}
            </Group>
          )
        })}

        {coming.length ? (
          <Group label={t("comingSoon")}>
            {coming.map((tool) => (
              <li key={tool.id}>
                <span aria-disabled="true" className="flex h-9 cursor-default items-center gap-2.5 px-2.5 text-sm text-muted-foreground">
                  <tool.icon aria-hidden className="size-4 shrink-0 opacity-60" />
                  <span className="truncate opacity-70">{toolWords(tTools, tool).name}</span>
                  {t.rich("coming", {
                    hidden,
                    badge: (chunks) => (
                      <span aria-hidden className="ms-auto rounded-sm border border-sidebar-border px-1.5 py-px text-[0.6875rem] leading-4">
                        {chunks}
                      </span>
                    ),
                  })}
                </span>
              </li>
            ))}
          </Group>
        ) : null}
      </ul>
    </nav>
  )
}
