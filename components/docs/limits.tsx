import { getRules } from "@/lib/publish/registry"
import type { NetworkRules } from "@/lib/publish/types"

/* What a network accepts in a post, read from the same rules the composer
   checks a post against (lib/publish/networks/<id>/rules.ts), so the docs
   say what the studio does. What is peculiar to one network (Instagram's
   hashtags, YouTube's title) is not in the shared limits; its page says it
   in words. */

const FORMATS: Record<string, string> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/gif": "GIF",
  "image/webp": "WebP",
  "video/mp4": "MP4",
  "video/quicktime": "MOV",
}

const number = new Intl.NumberFormat("en")
const list = new Intl.ListFormat("en", { type: "disjunction" })

const formats = (mimes: string[]) => list.format(mimes.map((mime) => FORMATS[mime] ?? mime))
const size = (bytes: number) =>
  bytes >= 1_000_000_000 ? `${number.format(bytes / 1_000_000_000)} GB` : `${number.format(Math.round(bytes / 1_000_000))} MB`

function rows({ maxChars, textOnly, media }: NetworkRules): [string, string][] {
  const images = media.maxImages > 0
  const video = media.maxVideos > 0
  const out: [string, string][] = [
    [
      "Text",
      `Up to ${number.format(maxChars)} characters. ${textOnly ? "A post can be text alone." : images ? "A post needs an image or a video." : "A post needs a video."}`,
    ],
  ]
  if (images) {
    out.push([
      "Images",
      `${media.maxImages === 1 ? "One" : `Up to ${media.maxImages}`} in a post. ${formats(media.imageMimes)}, up to ${size(media.maxImageBytes)} each.`,
    ])
  } else out.push(["Images", "Not accepted."])
  if (video) {
    const length = media.maxVideoSeconds === null ? "" : `, up to ${Math.round(media.maxVideoSeconds / 60)} minutes long`
    out.push(["Video", `One in a post. ${formats(media.videoMimes)}, up to ${size(media.maxVideoBytes)}${length}.`])
  } else out.push(["Video", "Not accepted."])
  if (images && video && !media.mixed) out.push(["Together", "Images and a video cannot go in the same post."])
  return out
}

export function Limits({ network }: { network: string }) {
  const rules = getRules(network)
  if (!rules) return null
  return (
    <dl className="mt-6 overflow-hidden rounded-lg border text-sm first:mt-0">
      {rows(rules).map(([name, value]) => (
        <div key={name} className="grid gap-x-4 gap-y-0.5 border-b px-3 py-2.5 last:border-b-0 sm:grid-cols-[6rem_minmax(0,1fr)]">
          <dt className="font-medium">{name}</dt>
          <dd className="leading-normal text-pretty text-muted-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
