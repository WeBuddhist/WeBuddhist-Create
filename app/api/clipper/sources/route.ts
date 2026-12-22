import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { LONGEST, MAX_NOTE_LENGTH } from "@/lib/clipper/rules"
import { openSource } from "@/lib/clipper/sources"
import { db } from "@/lib/db"
import { isModelConfigured, isTranscriberConfigured } from "@/lib/script/model"

/* Step one of bringing a video to the Clipper: say what is coming, and be
   told where to send it. The answer is a source, `waiting`, and the plan
   of the video's upload, which then goes up the way any file does
   (app/api/media/uploads/[assetId]). The sound follows through ./[sourceId]/audio.
   Refused before anything is sent when the video is not one the Clipper
   takes, the creator has brought the day's videos, or their room is full. */

const measure = z.number().finite().positive().max(1e9).nullish()
const body = z.object({
  filename: z.string().max(500),
  mime: z.string().max(100),
  bytes: z.number().int().positive(),
  width: measure,
  height: measure,
  durationMs: measure,
  // Room over the limit: lib/clipper/sources.ts tidies it.
  note: z
    .string()
    .max(MAX_NOTE_LENGTH * 4)
    .optional(),
  longestSeconds: z.union(LONGEST.map((seconds) => z.literal(seconds))).optional(),
})

export type OpenSourceResponse = Awaited<ReturnType<typeof openSource>>

export async function POST(request: Request) {
  return withUser(async (user) => {
    if (!isTranscriberConfigured() || !isModelConfigured())
      return answer({ error: "clipper_off", message: "Videos cannot be taken on this deployment yet: the Clipper is not set up." }, 503)
    return answer((await openSource(db(), user.id, body.parse(await request.json()))) satisfies OpenSourceResponse)
  })
}
