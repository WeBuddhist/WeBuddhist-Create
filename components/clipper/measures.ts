import { useTranslations } from "next-intl"

/* How long and how large, in the reader's language: the words for a
   clip's length and a file's size come from the messages
   (clipper.measures), and the numbers are written as that language
   writes them. A place in the talk ("3:41") is the same everywhere and
   stays lib/clipper/rules.ts's `clock`. */

/** "45 sec", "1 min 20 sec": how long a clip runs. */
export function useLengthLabel(): (ms: number) => string {
  const t = useTranslations("clipper.measures.length")
  return (ms) => {
    const total = Math.round(ms / 1000)
    const minutes = Math.floor(total / 60)
    const seconds = total % 60
    if (!minutes) return t("seconds", { seconds })
    return seconds ? t("minutesSeconds", { minutes, seconds }) : t("minutes", { minutes })
  }
}

/** One decimal place at most. */
const tenth = (value: number) => Math.round(value * 10) / 10

/** "850 MB", "1.2 GB": how large a video a creator brings is. */
export function useVideoSize(): (bytes: number) => string {
  const t = useTranslations("clipper.measures.size")
  return (bytes) =>
    bytes >= 1_000_000_000
      ? t("gb", { value: tenth(bytes / 1_000_000_000) })
      : t("mb", { value: Math.max(1, Math.round(bytes / 1_000_000)) })
}

/** "2.4 MB", "640 KB": how large a made clip is. */
export function useClipSize(): (bytes: number) => string {
  const t = useTranslations("clipper.measures.size")
  return (bytes) =>
    bytes >= 1_000_000 ? t("mb", { value: tenth(bytes / 1_000_000) }) : t("kb", { value: Math.max(1, Math.round(bytes / 1000)) })
}
