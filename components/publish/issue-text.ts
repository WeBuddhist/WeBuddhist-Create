import { messageOr } from "@/components/publish/message-or"
import type { Issue, NetworkRules } from "@/lib/publish/types"

/* What a network makes of a draft, in the page's language. An issue comes
   from the network's rules (lib/publish) as a code and an English
   sentence; the sentence in the page's language is the message of that
   code (publish.issues.<code>), with the numbers the sentence names.

   An issue carries no numbers of its own, so they are read here from where
   the rules took them: the network's limits, and its own count of the text
   it was shown. Where that is not enough (which file was the wrong type,
   how big the one too big was) the code has no message, and the issue's
   own English sentence is shown, as it is for a code this file has never
   heard of. issue-text.test.ts holds the English messages to the rules'
   own sentences, word for word. */

type Values = Record<string, string | number>

/** The numbers a code's message names, or null when they cannot be known from the rules. */
function valuesFor(code: string, rules: NetworkRules, text: string): Values | null {
  const { media } = rules
  switch (code) {
    case "media_required":
      return { kind: media.maxImages === 0 ? "video" : "any" }
    case "too_long":
      return { max: rules.maxChars, count: rules.countText(text) }
    case "too_many_images":
      return { max: media.maxImages }
    case "too_many_videos":
      return { max: media.maxVideos }
    case "video_length":
      return media.maxVideoSeconds === null ? null : { minutes: Math.round(media.maxVideoSeconds / 60) }
  }
  // A setting that is too long: option_<name>_long.
  const setting = /^option_(.+)_long$/.exec(code)
  if (setting) {
    const field = rules.options.find((option) => option.name === setting[1])
    return field?.type === "text" ? { max: field.maxLength } : null
  }
  return {}
}

/**
 * An issue's sentence in the page's language.
 *
 * `t` is the publisher's translator (the "publish" namespace); `text` is
 * the text the rules were shown, the network's own or the post's.
 */
export function issueText(t: { has(key: never): boolean }, issue: Issue, rules: NetworkRules, text: string): string {
  const values = valuesFor(issue.code, rules, text)
  if (!values) return issue.message
  return messageOr(t, `issues.${issue.code}`, issue.message, { name: rules.name, ...values })
}
