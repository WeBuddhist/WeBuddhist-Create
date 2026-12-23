import "server-only"
import { z } from "zod"

import { getCurrentUser, type CurrentUser } from "@/lib/auth"
import { CastError } from "@/lib/cast"
import { ClipperError } from "@/lib/clipper/clips"
import { CreditError, OutOfCredits } from "@/lib/credits"
import { FrameError } from "@/lib/frames"
import { VoiceError } from "@/lib/voice"
import { MediaError } from "@/lib/media"
import { ModelNotConfigured } from "@/lib/script/model"
import { ScriptError } from "@/lib/scripts"
import { StorageNotConfigured } from "@/lib/storage"
import { StorybookError } from "@/lib/storybooks"

/* The shape every JSON route handler under /api shares: find out who is
   calling (the proxy does not gate /api), run, and turn the refusals a
   creator should read into an answer with a message. Reading the session
   first is also what makes a handler request-time under Cache Components. */

const headers = { "Cache-Control": "no-store" }

export const answer = (body: unknown, status = 200) => Response.json(body, { status, headers })

export async function withUser(work: (user: CurrentUser) => Promise<Response>): Promise<Response> {
  const user = await getCurrentUser()
  if (!user) return answer({ error: "unauthenticated", message: "You are signed out. Reload the page and sign in again." }, 401)
  try {
    return await work(user)
  } catch (error) {
    if (
      error instanceof MediaError ||
      error instanceof ScriptError ||
      error instanceof CastError ||
      error instanceof FrameError ||
      error instanceof VoiceError ||
      error instanceof StorybookError ||
      error instanceof ClipperError ||
      error instanceof CreditError
    )
      return answer({ error: "refused", message: error.message }, 422)
    // Its own answer, so a page can tell "you have too few credits" from every other refusal.
    if (error instanceof OutOfCredits) return answer({ error: "out_of_credits", message: error.message }, 402)
    if (error instanceof StorageNotConfigured) return answer({ error: "storage_off", message: error.message }, 503)
    if (error instanceof ModelNotConfigured) {
      console.error(error.message)
      return answer({ error: "model_off", message: "Scripts cannot be written on this deployment yet: no AI model is set up." }, 503)
    }
    if (error instanceof z.ZodError) return answer({ error: "bad_request", message: "That request was not understood." }, 400)
    throw error
  }
}
