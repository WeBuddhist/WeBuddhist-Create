import Image from "next/image"

import { FilmStripIcon, ImageIcon } from "@/components/icons"
import type { MediaView } from "@/lib/media-rules"
import { cn } from "@/lib/utils"

/* One file, small. The link it is shown from is signed and private; it is
   shown as it is, because next.config.ts turns image optimisation off, so
   the server never fetches it a second time. The outline is black at a
   tenth, never a palette colour, so it does not tint the picture's edge. */
export function MediaThumb({ media, className }: { media: Pick<MediaView, "kind" | "url" | "altText" | "filename">; className?: string }) {
  const frame = cn(
    "relative flex aspect-square items-center justify-center overflow-hidden rounded-md bg-muted outline -outline-offset-1 outline-black/10 dark:outline-white/10",
    className,
  )
  if (!media.url) {
    const Icon = media.kind === "video" ? FilmStripIcon : ImageIcon
    return (
      <div className={frame} title={media.filename}>
        <Icon className="size-6 text-muted-foreground" />
      </div>
    )
  }
  return (
    <div className={frame}>
      {media.kind === "video" ? (
        // The first frame stands in for a poster; #t nudges browsers that would show black.
        <video src={`${media.url}#t=0.1`} preload="metadata" muted playsInline className="size-full object-cover" />
      ) : (
        <Image src={media.url} alt={media.altText ?? ""} fill className="object-cover" />
      )}
      {media.kind === "video" ? <FilmStripIcon className="absolute right-1 bottom-1 size-4 text-white drop-shadow" /> : null}
    </div>
  )
}
