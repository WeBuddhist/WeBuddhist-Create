import { useTranslations } from "next-intl"

import type { PostStatus, PostTargetStatus } from "@/lib/db/schema"

/* How each status reads to a creator: the words alone, with nothing drawn,
   so a server component can use them as well as the badges in status.tsx.
   Types only from the schema, so this is safe in the browser too.

   Each status is told twice, by a word and by a mark (status.tsx draws the
   mark), so it never rests on colour. Colour marks only what needs the
   creator: a post that failed or only partly went. The brand's red is for
   the one action on a page and for nothing that merely went well, so a
   published post stands on the page's own greys.

   The words are here twice. `label` below is the English, kept for
   whoever still reads it. What a page shows comes from the messages
   (publish.status in messages/), through useStatusLabels: the same words
   in the page's language. status-labels.test.ts holds the two together. */

export type StatusLook = {
  label: string
  variant: "default" | "secondary" | "destructive" | "outline"
  /** The mark drawn before the word, by its name in components/icons; none while `busy`, which draws a spinner. */
  mark?: "pencil" | "clock" | "check" | "warning"
  busy?: boolean
}

export const postLooks: Record<PostStatus, StatusLook> = {
  draft: { label: "Draft", variant: "outline", mark: "pencil" },
  scheduled: { label: "Scheduled", variant: "secondary", mark: "clock" },
  publishing: { label: "Publishing", variant: "secondary", busy: true },
  published: { label: "Published", variant: "secondary", mark: "check" },
  partial: { label: "Partly published", variant: "destructive", mark: "warning" },
  failed: { label: "Failed", variant: "destructive", mark: "warning" },
}

export const targetLooks: Record<PostTargetStatus, StatusLook> = {
  pending: { label: "Not started", variant: "outline" },
  queued: { label: "Waiting", variant: "secondary", busy: true },
  publishing: { label: "Sending", variant: "secondary", busy: true },
  processing: { label: "Processing", variant: "secondary", busy: true },
  published: { label: "Published", variant: "secondary", mark: "check" },
  failed: { label: "Failed", variant: "destructive", mark: "warning" },
  uncertain: { label: "Unknown", variant: "destructive", mark: "warning" },
}

export function postStatusLabel(status: PostStatus) {
  return postLooks[status].label
}

export function targetStatusLabel(status: PostTargetStatus) {
  return targetLooks[status].label
}

/**
 * The same words in the page's language.
 *
 * A hook, for a Client Component or a Server Component that is not async.
 * An async one asks for the same messages itself:
 * `(await getTranslations("publish.status"))(`post.${status}`)`.
 */
export function useStatusLabels() {
  const t = useTranslations("publish.status")
  return {
    post: (status: PostStatus) => t(`post.${status}`),
    target: (status: PostTargetStatus) => t(`target.${status}`),
  }
}
