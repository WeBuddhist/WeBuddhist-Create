import { useFormatter, useTranslations } from "next-intl"

import { getRules } from "@/lib/publish/registry"
import type { NetworkRules } from "@/lib/publish/types"

/* What a network accepts in a post, read from the same rules the composer
   checks a post against (lib/publish/networks/<id>/rules.ts), so the docs
   say what the studio does. What is peculiar to one network (Instagram's
   hashtags, YouTube's title) is not in the shared limits; its page says it
   in words.

   The numbers are the rules'; the sentences around them are the page's
   language's (docs.limits), each one whole, with the numbers, the list of
   formats and the size put into it. */

const FORMATS: Record<string, string> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/gif": "GIF",
  "image/webp": "WebP",
  "video/mp4": "MP4",
  "video/quicktime": "MOV",
}

function useRows({ maxChars, textOnly, media }: NetworkRules): [string, string][] {
  const t = useTranslations("docs.limits")
  const format = useFormatter()

  const formats = (mimes: string[]) =>
    format.list(
      mimes.map((mime) => FORMATS[mime] ?? mime),
      { type: "disjunction" },
    )
  const size = (bytes: number) =>
    bytes >= 1_000_000_000 ? t("gigabytes", { value: bytes / 1_000_000_000 }) : t("megabytes", { value: Math.round(bytes / 1_000_000) })

  const images = media.maxImages > 0
  const video = media.maxVideos > 0
  const out: [string, string][] = [
    [t("text"), t("textValue", { count: maxChars, needs: textOnly ? "textOnly" : images ? "imageOrVideo" : "video" })],
  ]
  if (images) {
    out.push([
      t("images"),
      t("imagesValue", { count: media.maxImages, formats: formats(media.imageMimes), size: size(media.maxImageBytes) }),
    ])
  } else out.push([t("images"), t("notAccepted")])
  if (video) {
    const about = { formats: formats(media.videoMimes), size: size(media.maxVideoBytes) }
    out.push([
      t("video"),
      media.maxVideoSeconds === null
        ? t("videoValue", about)
        : t("videoValueTimed", { ...about, minutes: Math.round(media.maxVideoSeconds / 60) }),
    ])
  } else out.push([t("video"), t("notAccepted")])
  if (images && video && !media.mixed) out.push([t("together"), t("togetherValue")])
  return out
}

export function Limits({ network }: { network: string }) {
  const rules = getRules(network)
  if (!rules) return null
  return <Rows rules={rules} />
}

function Rows({ rules }: { rules: NetworkRules }) {
  const rows = useRows(rules)
  return (
    <dl className="mt-6 overflow-hidden rounded-lg border text-sm first:mt-0">
      {rows.map(([name, value]) => (
        <div key={name} className="grid gap-x-4 gap-y-0.5 border-b px-3 py-2.5 last:border-b-0 sm:grid-cols-[6rem_minmax(0,1fr)]">
          <dt className="font-medium">{name}</dt>
          <dd className="leading-normal text-pretty text-muted-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
