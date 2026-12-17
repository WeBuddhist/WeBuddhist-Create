import { after } from "next/server"
import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { failFrame, finishFrame, keepFramesWaiting, notePrompt, referenceSheets, startFrames, type FrameJob } from "@/lib/frames"
import { rolling } from "@/lib/rolling"
import { drawFrame } from "@/lib/script/agents/draw"
import { writeFramePrompt } from "@/lib/script/agents/frames"
import { explain } from "@/lib/script/agents/run"
import { imageModel, scriptModel, type PictureModel, type ScriptModel } from "@/lib/script/model"
import { FRAMES_AT_ONCE, KEEP_WAITING_MS } from "@/lib/script/rules"

/* Draws the frames of a storyboard: the scenes named in the request, or
   every scene when none are. Each scene gets a frame row at once,
   `drawing`, and the answer comes back; the drawing goes on after it
   (`after`), FRAMES_AT_ONCE scenes at a time so the picture model is not
   asked for everything at once: the frames agent writes the scene's prompt, the
   sheets of the cast in the scene are read from the bucket, and the draw
   agent draws with them beside the prompt. The page finds each frame by
   polling the script. Refused (as a JSON message) when the look is not
   approved, the scenes are being drawn already, the creator has not the
   day's pictures left, or no model is set up. */

const request = z.object({ scenes: z.array(z.number().int().min(1)).min(1).max(100).optional() })

export async function POST(req: Request, ctx: RouteContext<"/api/scripts/[scriptId]/frames">) {
  return withUser(async (user) => {
    const { scriptId } = await ctx.params
    const id = z.uuid().parse(scriptId)
    const asked = request.parse((await req.json().catch(() => ({}))) ?? {})
    // Before any frame is opened: a deployment missing a model is refused here.
    const writer = scriptModel()
    const painter = imageModel()
    const jobs = await startFrames(db(), user.id, id, asked.scenes ?? null)

    const run = rolling(jobs, (job) => drawOne(user.id, job, writer, painter), {
      limit: FRAMES_AT_ONCE,
      everyMs: KEEP_WAITING_MS,
      stillWaiting: (waiting) =>
        keepFramesWaiting(
          db(),
          waiting.map((job) => job.frameId),
        ),
    })
    after(() => run)

    return answer({ ok: true, frames: jobs.map((job) => ({ id: job.frameId, sceneIndex: job.scene.index })) }, 202)
  })
}

async function drawOne(userId: string, job: FrameJob, writer: ScriptModel, painter: PictureModel) {
  try {
    const prompt = await writeFramePrompt({ scene: job.scene, look: job.look, cast: job.cast }, writer)
    await notePrompt(db(), job.frameId, prompt)
    const drawn = await drawFrame(job.look, prompt, await referenceSheets(job), painter)
    await finishFrame(
      db(),
      userId,
      job.frameId,
      { bytes: drawn.bytes, mime: drawn.mime, filename: `scene-${job.scene.index}.${drawn.mime.split("/")[1] ?? "png"}` },
      drawn.prompt,
    )
  } catch (error) {
    const message = explain(error)
      .replace(/^Writing took too long/, "Drawing took too long")
      .replace(/while writing the script/, "while drawing")
    await failFrame(db(), job.frameId, message).catch((failure) => console.error("frames: could not record a failed drawing", failure))
  }
}
