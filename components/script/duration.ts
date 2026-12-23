import { useTranslations } from "next-intl"

/** The words a length is said in: "script.duration" of the page's language. */
export type DurationWords = ReturnType<typeof useTranslations<"script.duration">>

/* A length as the interface says it, "30 sec", "5 min", "1 min 30 sec":
   what durationLabel (lib/script/rules.ts) says in English, in the
   language of the page. */
export function durationText(t: DurationWords, seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  if (minutes && rest) return t("minutesSeconds", { minutes, seconds: rest })
  return minutes ? t("minutes", { minutes }) : t("seconds", { seconds: rest })
}

/** Says a length in the page's language, for a component. */
export function useDurationText(): (seconds: number) => string {
  const t = useTranslations("script.duration")
  return (seconds) => durationText(t, seconds)
}
