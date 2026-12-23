import { isRedirectError } from "next/dist/client/components/redirect-error"

import type { ActionResult } from "@/app/[locale]/studio/publish/actions"

/* What a mutation makes of an action's answer. A refusal becomes an error
   carrying the action's own words, for the page to show.

   An action that ends in redirect() has no answer to give: Next rejects its
   promise with its own redirect error while the router takes the creator to
   the new page. That is the action having worked, so it is not passed on as
   a failure. */
export async function unwrap(result: Promise<ActionResult>): Promise<void> {
  let outcome: ActionResult
  try {
    outcome = await result
  } catch (failure) {
    if (isRedirectError(failure)) return
    throw failure
  }
  if (!outcome.ok) throw new Error(outcome.message)
}
