/* Credits, in the parts the browser and the server both need: what a new
   creator starts with, what each thing the studio's AI makes takes, and
   how a balance is put into words. Safe to import in the browser.

   The studio pays for every script, picture, recording and transcript,
   and charges creators nothing. Credits are how that stays inside what
   the organisation can afford: a creator starts with a few, spends them as
   the AI works, and asks for more with a reason when they run low, which
   someone on the team answers by hand (lib/credits.ts).

   One credit is about one US cent of what the studio pays (docs/operations.md,
   "Credits"). The prices are rounded to whole credits, upward for the
   small things, so that a creator can count them. */

/** What every creator has on the day they first open the studio. The same number is the default of `users.credits`. */
export const STARTING_CREDITS = 100

/** A creator can ask for more once they have fewer than this left. */
export const LOW_CREDITS = 30

export const MAX_REASON_LENGTH = 1_000
export const MAX_REPLY_LENGTH = 500
/** The most an admin adds, or takes away, in one go. */
export const MAX_GRANT = 10_000
/** What the approval form offers before the admin changes it. */
export const DEFAULT_GRANT = 100

/* Everything that takes credits, by the name kept with each spend. */
export const MADE = ["search", "plan", "script", "revise", "look", "sheet", "frame", "cover", "recording", "transcript", "clips"] as const
export type Made = (typeof MADE)[number]

export const isMade = (value: string): value is Made => (MADE as readonly string[]).includes(value)

/** What one of each takes. A transcript is the exception: it is priced by its length (transcriptCredits). */
export const PRICES: Record<Exclude<Made, "transcript">, number> = {
  /** A question put to the WeBuddhist library. */
  search: 1,
  /** A story planned from a request. */
  plan: 1,
  /** A script written from its plan. */
  script: 2,
  /** A finished script written again with the creator's notes. */
  revise: 2,
  /** The look and the cast proposed for a story. */
  look: 1,
  /** A character's design sheet. */
  sheet: 4,
  /** One scene of the storyboard. */
  frame: 4,
  /** A storybook's cover. */
  cover: 4,
  /** One scene read aloud. */
  recording: 1,
  /** Clips proposed from a talk that has been written down. */
  clips: 2,
}

/** How many minutes of a talk one credit writes down. */
export const TRANSCRIPT_MINUTES_PER_CREDIT = 3

/** What writing down a talk of this length takes: a credit for every three minutes begun. */
export const transcriptCredits = (durationMs: number) =>
  Math.max(1, Math.ceil(Math.max(0, durationMs) / (TRANSCRIPT_MINUTES_PER_CREDIT * 60_000)))

/** What a spend is called in a creator's list of what they used. */
export const MADE_LABELS: Record<Made, string> = {
  search: "Library search",
  plan: "Story planned",
  script: "Script written",
  revise: "Script revised",
  look: "Look proposed",
  sheet: "Character sheet",
  frame: "Storyboard frame",
  cover: "Cover picture",
  recording: "Voice recording",
  transcript: "Video written down",
  clips: "Clips proposed",
}

/** "1 credit", "12 credits". */
export const creditsInWords = (credits: number) => `${credits.toLocaleString("en")} ${credits === 1 ? "credit" : "credits"}`

/* What having no limit is called wherever it is shown as a name: the
   sidebar, the Credits page, an admin's list. The word is the dharma's.
   The four immeasurables (kindness, compassion, joy and equanimity) are
   wished for all beings without measure, in every tradition, and "without
   measure" is what the word says here. What it means in the studio is
   always written beside or under it in plain words (NO_LIMIT_MEANS). */
export const NO_LIMIT_NAME = "Immeasurable"
export const NO_LIMIT_MEANS = "No limit: nothing you make is counted against a balance."

/** Where a creator sees their balance and asks for more. */
export const CREDITS_HREF = "/studio/credits"
/** Where an admin answers requests. */
export const CREDITS_ADMIN_HREF = "/studio/credits/requests"

/* What the studio knows of a creator's credits, as their pages show it. */
export type Standing = {
  /** What is left. Not below zero. */
  credits: number
  /** No limit: nothing is taken from the balance. */
  unlimited: boolean
}

export type RequestStatus = "pending" | "approved" | "declined"

/** What the sidebar asks for: the balance, and for an admin how many requests wait. */
export type CreditsSummary = Standing & {
  admin: boolean
  /** Requests waiting for an answer. Zero for anyone who is not an admin. */
  waiting: number
}
