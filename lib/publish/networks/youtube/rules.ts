import { noMedia, validateCommon, type NetworkRules } from "@/lib/publish/types"

/* YouTube: one video with a title; the post's text is its description.
   YouTube decides by itself whether a short vertical video is a Short.
   The privacy chosen here is the one YouTube uses: since December 2026
   uploads are no longer locked to private before an API audit. */
const base: Omit<NetworkRules, "validate"> = {
  id: "youtube",
  name: "YouTube",
  connect: {
    kind: "oauth",
    intro: "You will be sent to Google to choose the channel and allow the studio to upload videos to it.",
  },
  maxChars: 5000,
  textOnly: false,
  textRequired: false,
  media: {
    ...noMedia,
    maxVideos: 1,
    videoMimes: ["video/mp4", "video/quicktime"],
    maxVideoBytes: 1_000_000_000,
  },
  options: [
    { name: "title", label: "Title", type: "text", maxLength: 100, required: true, placeholder: "What the video is called on YouTube" },
    {
      name: "privacy",
      label: "Who can see it",
      type: "select",
      default: "public",
      choices: [
        { value: "public", label: "Public" },
        { value: "unlisted", label: "Unlisted (anyone with the link)" },
        { value: "private", label: "Private" },
      ],
    },
  ],
  // YouTube API Services Developer Policies, III.D.2.3 (Revocation).
  forgetsOnDisconnect: true,
  // YouTube counts the description in characters as JavaScript does.
  countText: (text) => text.length,
}

export const youtubeRules: NetworkRules = {
  ...base,
  validate(draft) {
    const issues = validateCommon(base, draft)
    // YouTube rejects angle brackets in both fields outright.
    const title = typeof draft.options.title === "string" ? draft.options.title : ""
    if (/[<>]/.test(title)) issues.push({ level: "error", code: "title_brackets", message: "A YouTube title cannot contain < or >." })
    if (/[<>]/.test(draft.body)) {
      issues.push({ level: "error", code: "description_brackets", message: "A YouTube description cannot contain < or >." })
    }
    return issues
  },
}
