"use client"

import { useLocale, useTranslations } from "next-intl"
import { Link } from "@/i18n/navigation"
import { useMutation } from "@tanstack/react-query"

import { ArrowRightIcon, BookOpenIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { unwrap } from "@/components/publish/unwrap"
import { createStorybookAction } from "@/app/[locale]/studio/script/storybooks/actions"
import type { ScriptView } from "@/lib/scripts"
import { scenes } from "@/lib/script/rules"
import { unpicturedScenes } from "@/lib/storybook/rules"

/* The scenes' numbers as a list in the page's language: "3", "2, 3 and 5".
   The studio's English is written the British way, without a comma before
   the "and", which plain "en" would add. */
const numbered = (list: number[], locale: string) =>
  new Intl.ListFormat(locale === "en" ? "en-GB" : locale, { type: "conjunction" }).format(list.map(String))

/* The way from a finished storyboard to its storybook. It can be taken once
   every scene has its picture, and says which do not until then. A story
   has one book: once made, the button opens it instead of making another.
   Books made before that rule (newest first) are still listed. */
export function MakeStorybook({
  script,
  storybooks,
  onError,
}: {
  script: ScriptView
  storybooks: { id: string; title: string }[]
  onError: (message: string | null) => void
}) {
  const t = useTranslations("storybook.maker")
  const locale = useLocale()
  const make = useMutation({
    mutationFn: () => unwrap(createStorybookAction(script.id)),
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
  const list = scenes(script.body)
  const missing = unpicturedScenes(list.length, script.frames)
  // The picture a book would take is the newest; the frames come newest first.
  const outdated = list
    .filter(({ index }) => script.frames.find((frame) => frame.sceneIndex === index && frame.status === "drawn" && frame.picture)?.stale)
    .map(({ index }) => index)
  // Made, the page is about to change to the book; the button stays busy until it does.
  const making = make.isPending || make.isSuccess
  const made = storybooks[0]

  return (
    <section aria-labelledby="storybook-heading" className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id="storybook-heading" className="font-heading font-medium">
            {t("title")}
          </h3>
          <p id="storybook-help" className="text-pretty text-muted-foreground">
            {made
              ? t("ready")
              : missing.length > 0
                ? t("missing", { count: missing.length, scenes: numbered(missing, locale) })
                : outdated.length > 0
                  ? t("readyOutdated", { count: outdated.length, scenes: numbered(outdated, locale) })
                  : t("ready")}
          </p>
        </div>
        {made ? (
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/studio/script/storybooks/${made.id}`} />}>
            <BookOpenIcon data-icon="inline-start" />
            {t("open")}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            disabled={missing.length > 0 || making}
            aria-describedby="storybook-help"
            onClick={() => make.mutate()}
          >
            {making ? <Spinner data-icon="inline-start" /> : <BookOpenIcon data-icon="inline-start" />}
            {t("make")}
          </Button>
        )}
      </div>
      {storybooks.length > 1 ? (
        <ul aria-label={t("made")} className="flex flex-wrap gap-x-4 gap-y-1">
          {storybooks.map((storybook) => (
            <li key={storybook.id}>
              <Link
                href={`/studio/script/storybooks/${storybook.id}`}
                className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
              >
                {storybook.title}
                <ArrowRightIcon />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
