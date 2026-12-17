import { after } from "next/server"
import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { rolling } from "@/lib/rolling"
import { explain } from "@/lib/script/agents/run"
import { speakScene } from "@/lib/script/agents/voice"
import { speechModel, type VoiceModel } from "@/lib/script/model"
import { CLIPS_AT_ONCE, KEEP_WAITING_MS } from "@/lib/script/rules"
import { failClip, finishClip, keepClipsWaiting, startClips, type ClipJob } from "@/lib/voice"

/* Records the voice-over of a story: the scenes named in the request, or
   every scene when none are. Each scene gets a clip row at once,
   `recording`, and the answer comes back; the reading goes on after it
   (`after`), CLIPS_AT_ONCE scenes at a time so the voice model is not
   asked for everything at once. The page finds each clip by polling the script.
   Refused (as a JSON message) when the scenes are being recorded already,
   the creator has not the day's clips left, or no voice model is set up. */

const request = z.object({ scenes: z.array(z.number().int().min(1)).min(1).max(100).optional() })

export async function POST(req: Request, ctx: RouteContext<"/api/scripts/[scriptId]/voice">) {
  return withUser(async (user) => {
    const { scriptId } = await ctx.params
    const id = z.uuid().parse(scriptId)
    const asked = request.parse((await req.json().catch(() => ({}))) ?? {})
    // Before any clip is opened: a deployment missing the model is refused here.
    const reader = speechModel()
    const jobs = await startClips(db(), user.id, id, asked.scenes ?? null)

    const run = rolling(jobs, (job) => readOne(user.id, job, reader), {
      limit: CLIPS_AT_ONCE,
      everyMs: KEEP_WAITING_MS,
      stillWaiting: (waiting) =>
        keepClipsWaiting(
          db(),
          waiting.map((job) => job.clipId),
        ),
    })
    after(() => run)

    return answer({ ok: true, clips: jobs.map((job) => ({ id: job.clipId, sceneIndex: job.sceneIndex })) }, 202)
  })
}

async function readOne(userId: string, job: ClipJob, reader: VoiceModel) {
  try {
    const spoken = await speakScene({ text: job.text, language: job.language, voice: job.voice }, reader)
    await finishClip(db(), userId, job.clipId, {
      bytes: spoken.bytes,
      mime: spoken.mime,
      filename: `scene-${job.sceneIndex}.${spoken.mime === "audio/mpeg" ? "mp3" : "wav"}`,
      durationMs: spoken.durationMs,
    })
  } catch (error) {
    const message = explain(error)
      .replace(/^Writing took too long/, "Reading took too long")
      .replace(/while writing the script/, "while reading")
    await failClip(db(), job.clipId, message).catch((failure) => console.error("voice: could not record a failed reading", failure))
  }
}
