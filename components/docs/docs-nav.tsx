"use client"

import { Suspense } from "react"
import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import { usePathname } from "@/i18n/navigation"

import type { DocsNavNode } from "@/lib/docs"
import { cn } from "@/lib/utils"

/* The docs' menu: every page, in the order the folders' meta.json files
   give. A folder at the top is a section with its name over its pages; a
   folder further in is its own page with the others under it.

   Which page is current comes from the URL, read behind its own boundary
   as the studio's sidebar does (components/studio/studio-sidebar.tsx); the
   fallback is the menu unmarked. */
type Props = {
  nodes: DocsNavNode[]
  /** Called when a link is followed: the phone's menu closes itself. */
  onNavigate?: () => void
}

export function DocsNav(props: Props) {
  return (
    <Suspense fallback={<Menu {...props} pathname={null} />}>
      <CurrentMenu {...props} />
    </Suspense>
  )
}

function CurrentMenu(props: Props) {
  return <Menu {...props} pathname={usePathname()} />
}

const link =
  "block rounded-md px-2 py-1.5 text-sm text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2 " +
  "aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"

function Menu({ nodes, onNavigate, pathname }: Props & { pathname: string | null }) {
  const t = useTranslations("common.nav")
  const item = (node: DocsNavNode) =>
    node.href ? (
      <Link prefetch href={node.href} aria-current={node.href === pathname ? "page" : undefined} onClick={onNavigate} className={link}>
        {node.title}
      </Link>
    ) : (
      <span className="block rounded-md px-2 py-1.5 text-sm text-muted-foreground">{node.title}</span>
    )

  const list = (children: DocsNavNode[], nested: boolean) => (
    <ul className={cn("flex flex-col gap-px", nested && "mt-px ml-[0.9375rem] border-l pl-2")}>
      {children.map((node) => (
        <li key={node.href ?? node.title}>
          {item(node)}
          {/* A folder's own page is the first of its children: it is already the link above. */}
          {node.children
            ? list(
                node.children.filter((child) => child.href !== node.href),
                true,
              )
            : null}
        </li>
      ))}
    </ul>
  )

  const pages = nodes.filter((node) => !node.children)
  const sections = nodes.filter((node) => node.children)

  return (
    <nav aria-label={t("docs")} className="flex flex-col gap-6">
      {pages.length > 0 ? list(pages, false) : null}
      {sections.map((section) => (
        <section key={section.title} aria-label={section.title}>
          <h2 className="px-2 pb-1.5 text-xs font-medium text-foreground">{section.title}</h2>
          {list(section.children ?? [], false)}
        </section>
      ))}
    </nav>
  )
}
