import { keepClipFileAction } from "@/app/[locale]/studio/clipper/actions"
import { localFile } from "@/lib/clipper/bring"
import { MakeError, makeClip } from "@/lib/clipper/make"
import { CLIP_MIME, renderPlan, type ClipView, type Made, type ShownCue } from "@/lib/clipper/rules"
import { api, measure, sendToPlan, UploadError, type Plan } from "@/lib/upload-client"

/* The browser's side of making a clip into a video, from the press of
   "Make the clip" to the clip being the studio's:

     1. the clip is made here, from the file this tab holds
        (lib/clipper/make.ts);
     2. the studio is told how large it is and says where to send it;
     3. it goes up like any upload, and the studio ties it to its clip.

   Clips are made one at a time: each one keeps the computer's video chip
   busy, and two at once only take as long as two in a row. What is being
   made is kept here, outside any page, so moving around the studio does
   not stop it. Closing or reloading the tab does. The pages read this
   through components/clipper/use-making.ts. */

export type Making = {
  clipId: string
  sourceId: string
  /** In line behind another clip, being made, or on its way to the studio. */
  phase: "waiting" | "making" | "sending"
  /** How far the phase is, 0 to 1. */
  progress: number
  /** Why it could not be made. */
  error: string | null
  /** The clip as the studio now has it, once it is made: for the page to take, and then put this away. */
  made: ClipView | null
}

const jobs = new Map<string, Making>()
const stops = new Map<string, AbortController>()
const listeners = new Set<() => void>()
let snapshot: Making[] = []
/** The line: each clip is made after the one before it has finished, however that went. */
let line: Promise<void> = Promise.resolve()

function changed() {
  snapshot = [...jobs.values()]
  for (const listener of listeners) listener()
}

/* A change from one run of a clip. A run that was stopped can still be
   winding down when the same clip is asked for again, so a change counts
   only while that run is the clip's current one. */
function setOf(clipId: string, stop: AbortController, change: Partial<Making>) {
  const job = jobs.get(clipId)
  if (!job || stops.get(clipId) !== stop) return
  jobs.set(clipId, { ...job, ...change })
  changed()
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const makings = () => snapshot

/** Whether a clip is still being made or sent: the tab should stay open. */
export const busyMaking = () => snapshot.some((job) => !job.error && !job.made)

/* Makes a clip from the file this tab holds for its source, as `from`
   says, with `cues` written on it when it has captions, and gives it to
   the studio. Returns at once; how it goes is in the job. A clip already
   in the line is left as it is. */
export function make(clipId: string, sourceId: string, from: Made, cues: ShownCue[] | null = null) {
  const before = jobs.get(clipId)
  if (before && !before.error && !before.made) return
  const stop = new AbortController()
  stops.set(clipId, stop)
  jobs.set(clipId, { clipId, sourceId, phase: "waiting", progress: 0, error: null, made: null })
  changed()
  line = line.then(() => run(clipId, sourceId, from, cues, stop))
}

async function run(clipId: string, sourceId: string, from: Made, cues: ShownCue[] | null, stop: AbortController) {
  const { signal } = stop
  if (signal.aborted) return
  const set = (change: Partial<Making>) => setOf(clipId, stop, change)
  try {
    const file = localFile(sourceId)
    if (!file) throw new MakeError("Choose the video file again, so the clip can be made from it.")
    const picture = await measure(file)
    if (!picture.width || !picture.height)
      throw new MakeError("This browser could not open that video. Try it in Chrome or Edge on a computer.")
    const plan = renderPlan(from, { width: picture.width, height: picture.height }, from.captions ? cues : null)

    set({ phase: "making", progress: 0 })
    const clip = await makeClip(file, plan, (progress) => set({ progress }), signal)

    set({ phase: "sending", progress: 0 })
    const upload = await api<Plan>(`/api/clipper/clips/${clipId}/file`, {
      method: "POST",
      signal,
      body: JSON.stringify({ bytes: clip.size, width: plan.width, height: plan.height, durationMs: from.endMs - from.startMs }),
    })
    await sendToPlan(upload, clip, CLIP_MIME, (progress) => set({ progress }), signal)
    if (signal.aborted) return
    const result = await keepClipFileAction(clipId, upload.assetId, from)
    if (!result.ok) throw new MakeError(result.message)
    set({ progress: 1, made: result.clip })
  } catch (error) {
    // Stopped by the creator: there is nothing to say. Anything else is said, so no clip is left looking busy.
    if (signal.aborted) return
    if (!(error instanceof MakeError || error instanceof UploadError)) console.error("clipper:", error)
    set({
      error: error instanceof MakeError || error instanceof UploadError ? error.message : "The clip could not be made. Try again.",
    })
  } finally {
    if (stops.get(clipId) === stop) stops.delete(clipId)
  }
}

/** Stops a clip being made, or puts away one that is finished or failed. */
export function putAway(clipId: string) {
  stops.get(clipId)?.abort()
  stops.delete(clipId)
  if (jobs.delete(clipId)) changed()
}

/** Stops every clip of a source: the creator deleted the video. */
export function putAwayOf(sourceId: string) {
  for (const job of [...jobs.values()]) if (job.sourceId === sourceId) putAway(job.clipId)
}
