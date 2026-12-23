import { useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"

import { LocalTime } from "@/components/local-time"
import { bookFonts } from "@/components/storybook/fonts"
import { CoverView } from "@/components/storybook/opening"
import type { StorybookCard } from "@/lib/storybooks"

/** Storybooks as their covers, as many across as fit. */
export function StorybookList({ storybooks }: { storybooks: StorybookCard[] }) {
  const t = useTranslations("storybook.list")
  return (
    <ul className={`grid grid-cols-[repeat(auto-fill,minmax(min(11rem,100%),1fr))] gap-6 ${bookFonts}`}>
      {storybooks.map((storybook) => (
        <li key={storybook.id} className="min-w-0">
          <Link
            href={`/studio/script/storybooks/${storybook.id}`}
            className="group flex flex-col gap-2 text-sm outline-offset-4 outline-primary focus-visible:outline-2"
          >
            <div aria-hidden className="outline-1 outline-border group-hover:outline-foreground/40">
              <CoverView whole={storybook.book} cover={storybook.book.cover} picture={storybook.cover} />
            </div>
            <span className="line-clamp-2 font-medium break-words">{storybook.title}</span>
            <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground tabular-nums">
              {t("pages", { count: storybook.openings })}
              <span aria-hidden>·</span>
              <LocalTime iso={storybook.at} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
