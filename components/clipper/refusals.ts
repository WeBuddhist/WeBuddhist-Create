import { useTranslations } from "next-intl"

import { useVideoSize } from "@/components/clipper/measures"
import { whyNotClip, whyNotSource, type Cut } from "@/lib/clipper/rules"

/* Why the Clipper will not take a video or make a clip, in the reader's
   language. lib/clipper/rules.ts decides and gives the reason as data;
   the words are in the messages (clipper.refusals). The server gives the
   same refusals in English (refusalForSource, refusalForClip), and a page
   asks here first, so a creator rarely meets those. */

/** For a video a creator picked: the refusal to show, or null when the Clipper will take it. */
export function useSourceRefusal(): (file: { type: string; size: number }, durationMs?: number | null) => string | null {
  const t = useTranslations("clipper.refusals.source")
  const size = useVideoSize()
  return (file, durationMs) => {
    const why = whyNotSource(file, durationMs)
    if (!why) return null
    if (why.reason === "tooLarge") return t("tooLarge", { limit: size(why.limitBytes), size: size(why.bytes) })
    if (why.reason === "tooLong") return t("tooLong", { limit: why.limitMinutes, minutes: why.minutes })
    return t(why.reason)
  }
}

/** For a clip a creator marked: the refusal to show, or null when it can be made. */
export function useClipRefusal(): (cut: Cut) => string | null {
  const t = useTranslations("clipper.refusals.clip")
  return (cut) => {
    const why = whyNotClip(cut)
    if (!why) return null
    return why.reason === "tooShort" ? t("tooShort", { seconds: why.seconds }) : t("tooLong", { minutes: why.minutes })
  }
}
