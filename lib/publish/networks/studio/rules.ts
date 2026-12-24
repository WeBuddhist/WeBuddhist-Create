import { validateCommon, type NetworkRules } from "@/lib/publish/types"

/* WeBuddhist Studio: the spaces an author runs at studio.webuddhist.com.
   A post there is text with up to ten pictures, or one short vertical
   video, which the Studio shows as a reel. The limits are the Studio
   backend's own (docs/webuddhist-studio-integration.md). A reel's shape,
   length and frame rate are checked by the Studio after the upload, so
   what can be checked here is checked here first. */

/** The languages the Studio lists, as it spells their codes. A reel must say which it is in. */
export const STUDIO_LANGUAGES: { value: string; label: string }[] = [
  { value: "EN", label: "English" },
  { value: "BO", label: "Tibetan" },
  { value: "ZH", label: "Chinese (Traditional)" },
  { value: "ZH-HANS", label: "Chinese (Simplified)" },
  { value: "HI", label: "Hindi" },
  { value: "NE", label: "Nepali" },
  { value: "MN", label: "Mongolian" },
  { value: "TH", label: "Thai" },
  { value: "MY", label: "Burmese" },
  { value: "VI", label: "Vietnamese" },
  { value: "MR", label: "Marathi" },
  { value: "SI", label: "Sinhala" },
  { value: "BN", label: "Bengali" },
]

const base: Omit<NetworkRules, "validate"> = {
  id: "studio",
  name: "WeBuddhist Studio",
  connect: {
    kind: "session",
    intro:
      "Your WeBuddhist account is the sign-in, so there is nothing more to sign in to: every space you are an author in is connected by itself, and you can disconnect any you do not want here.",
    home: "https://studio.webuddhist.com",
  },
  maxChars: 2200,
  textOnly: true,
  textRequired: false,
  media: {
    maxImages: 10,
    maxVideos: 1,
    mixed: false,
    imageMimes: ["image/jpeg", "image/png", "image/webp"],
    videoMimes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 5_000_000,
    maxVideoBytes: 300_000_000,
    maxVideoSeconds: 180,
  },
  options: [{ name: "language", label: "Language of the video", type: "select", choices: STUDIO_LANGUAGES, default: "EN" }],
  countText: (text) => text.length,
}

export const studioRules: NetworkRules = {
  ...base,
  validate(draft) {
    const issues = validateCommon(base, draft)
    const video = draft.media.find((item) => item.kind === "video")
    if (video) {
      // A reel is vertical. The browser's measurements are advice, so an unmeasured video passes.
      if (video.width !== null && video.height !== null && video.width >= video.height) {
        issues.push({
          level: "error",
          code: "video_shape",
          message: "WeBuddhist Studio takes vertical video only, taller than it is wide.",
        })
      }
      if (video.durationMs !== null && video.durationMs < 3000) {
        issues.push({ level: "error", code: "video_short", message: "WeBuddhist Studio needs a video of at least 3 seconds." })
      }
    }
    return issues
  },
}
