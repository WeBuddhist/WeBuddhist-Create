/* What came of a visit to a network's sign-in page, by the code the
   callback puts in the address (app/api/connect/[network]/callback), or
   of confirming a sign-in for a network that reuses the studio's own
   (lib/publish/session-connect.ts). The words are all here: nothing a
   link could carry is shown as it stands.

   Two places read this: the accounts page, which says it, and the docs
   (content/docs/publish/connect/troubleshooting.mdx), which quote it and
   say what to do, so the two cannot drift apart. A new code needs a
   section there; lib/docs.test.ts checks. */
export const connectProblems = {
  unavailable: "That network cannot be connected here.",
  declined: "You left the network's sign-in page without allowing the studio, so nothing was connected.",
  expired: "The sign-in took too long, or was started in another window. Try again.",
  failed: "The network did not complete the sign-in. Try again.",
  no_ongoing_access:
    "Google did not grant ongoing access. Remove the studio under your Google account's third-party access, then connect again.",
  permission_missing: "The studio needs permission to upload videos. Connect again and leave that box ticked.",
  no_channel: "That Google account has no YouTube channel. Create one on YouTube, then connect again.",
  no_pages: "No Facebook Page was shared with the studio. Connect again and choose at least one Page you can post to.",
  no_instagram:
    "No Instagram account was shared with the studio. Connect again and choose a professional account (Business or Creator); a personal account can be switched in Instagram's settings.",
  different_account: "That is a different account from the one you are signed in here with. Confirm with the same Google or Apple account.",
  no_account:
    "You have no WeBuddhist Studio account yet, and the studio does not know your full name to make one. Sign in to the Studio once, then connect again.",
  inactive: "Your WeBuddhist Studio account is not active, so nothing can be posted to it from here.",
  no_spaces:
    "You are not an author in any WeBuddhist Studio space yet. A space is joined by invitation: ask the admin of one to add you as an author, and it will be listed here.",
} as const

export type ConnectProblem = keyof typeof connectProblems

/** The words for a code from the address; an unknown code gets the general ones. */
export function connectProblemMessage(code: string): string {
  return Object.hasOwn(connectProblems, code) ? connectProblems[code as ConnectProblem] : connectProblems.failed
}
