import { ArrowSquareOutIcon, CheckCircleIcon, QuotesIcon, WarningIcon } from "@phosphor-icons/react/dist/ssr"

import { Badge } from "@/components/ui/badge"
import { sourceAnchor } from "@/components/script/script-text"
import { citedKeys, quoteCheck, type QuoteCheck, type ScriptSource } from "@/lib/script/rules"

/* The passages a script cites, in the order it first cites them, each
   under the number its marks carry in the text. A passage is shown whole,
   as the library gave it when the script was written, with what the words
   themselves can show about how the script used it (quoteCheck): quoted
   word for word, quoted in words that are not the passage's, or drawn on
   without quoting. The second is what a creator should read before
   publishing, so it is the one that stands out.

   A script not in English cannot quote an English passage word for word,
   so there a quotation that differs is a translation, and is called one. */

const checks: Record<QuoteCheck, { label: string; translated?: string; icon: typeof QuotesIcon; warn?: true }> = {
  verbatim: { label: "Quoted word for word", icon: CheckCircleIcon },
  differs: {
    label: "The quotation differs from the passage",
    translated: "Translated: read it against the passage",
    icon: WarningIcon,
    warn: true,
  },
  none: { label: "Drawn on, not quoted", icon: QuotesIcon },
}

type Props = {
  body: string
  sources: ScriptSource[]
  /** The script's language, when it is known: "en", "bo". */
  language: string | null
}

export function Sources({ body, sources, language }: Props) {
  const cited = citedKeys(body).flatMap((key) => sources.filter((source) => source.key === key))
  if (cited.length === 0) {
    return (
      <p className="text-sm text-pretty text-muted-foreground">
        This script cites no passage from the WeBuddhist library, so anything it says about a text is in its own words. Check those before
        you publish.
      </p>
    )
  }
  return (
    <ol className="flex flex-col gap-4">
      {cited.map((source, index) => {
        const check = checks[quoteCheck(body, source)]
        const translated = check.translated && language !== null && language !== "en"
        return (
          <li key={source.key} id={sourceAnchor(source.key)} className="flex scroll-mt-24 flex-col gap-2 border p-3 target:border-primary">
            <div className="flex items-baseline gap-2 text-sm">
              <span className="font-medium text-primary tabular-nums">{index + 1}</span>
              <span className="min-w-0 font-medium break-words">
                {source.title}
                {source.reference ? <span className="font-normal text-muted-foreground">, {source.reference}</span> : null}
              </span>
            </div>
            <p className="max-h-48 overflow-y-auto text-sm leading-relaxed break-words whitespace-pre-line text-muted-foreground">
              {source.text}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <Badge variant={check.warn && !translated ? "destructive" : "outline"} className="gap-1 font-normal [&>svg]:size-3.5!">
                <check.icon aria-hidden />
                {translated ? check.translated : check.label}
              </Badge>
              {source.url ? (
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-xs text-primary underline-offset-2 outline-primary hover:underline focus-visible:outline-2"
                >
                  Where this edition is from
                  <ArrowSquareOutIcon aria-hidden className="size-3.5" />
                </a>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
