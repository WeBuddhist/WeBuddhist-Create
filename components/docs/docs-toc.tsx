"use client"

import { useId } from "react"
import { useTranslations } from "next-intl"
import { AnchorProvider, TOCItem, type TOCItemType } from "fumadocs-core/toc"

import { cn } from "@/lib/utils"

/* The headings of the page being read, beside it where there is room. The
   one in view is marked as the page scrolls (Fumadocs watches the
   headings). A page with fewer than two headings has no use for it. */
export function DocsToc({ items }: { items: TOCItemType[] }) {
  const label = useId()
  const t = useTranslations("docs.toc")
  if (items.length < 2) return null

  return (
    <AnchorProvider toc={items} single>
      <nav aria-labelledby={label}>
        <h2 id={label} className="text-xs font-medium">
          {t("title")}
        </h2>
        <ul className="mt-3 border-l">
          {items.map((item) => (
            <li key={item.url}>
              <TOCItem
                href={item.url}
                className={cn(
                  "-ml-px block border-l border-transparent py-1 pl-3 text-sm leading-snug text-muted-foreground -outline-offset-2 outline-primary transition-colors duration-150 hover:text-foreground focus-visible:outline-2",
                  "data-[active=true]:border-primary data-[active=true]:text-foreground",
                  item.depth > 2 && "pl-6",
                )}
              >
                {item.title}
              </TOCItem>
            </li>
          ))}
        </ul>
      </nav>
    </AnchorProvider>
  )
}
