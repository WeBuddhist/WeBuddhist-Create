import { deleteSourceAction } from "@/app/[locale]/studio/clipper/actions"
import type { OpenSourceResponse } from "@/app/api/clipper/sources/route"
import { refusalForSource, titleFromFilename, type Longest } from "@/lib/clipper/rules"
import { SoundError, takeSound } from "@/lib/clipper/sound"
import { creditsChanged } from "@/lib/credits/changed"
import { api, measure, sendToPlan, UploadError, type Plan } from "@/lib/upload-client"

/* The browser's side of bringing a video to the Clipper, from the file
   the creator picks to the moment the studio starts listening:

     1. the studio is told what is coming and opens a source;
     2. the video starts on its way to storage, in parts;
     3. meanwhile the sound is taken out of the video here in the browser
        (lib/clipper/sound.ts), sent up, and the source is handed over.

   The sound is a few megabytes and arrives long before the video does, so
   the talk is being written down while the video is still going up.

   What is on its way is kept here, outside any page, so that going from
   the Clipper's front page to the video's own page (or anywhere else in
   the studio) does not stop it. Closing or reloading the tab does: the
   file is only in this tab. The pages read this through
   components/clipper/use-bringing.ts. */

export type Bringing = {
  /** This tab's own name for it, from the moment the file is picked. */
  key: string
  /** The source, once the studio has opened one. */
  sourceId: string | null
  title: string
  bytes: number
  /** How long the video runs, when the browser could tell. */
  durationMs: number | null
  /** How far the video's upload is, 0 to 1; 1 once it is in. */
  video: number
  videoDone: boolean
  /** Why the video's upload stopped, when it did. The source lives on: its sound may be in. */
  videoError: string | null
  /** How far the sound is: being taken out of the video (0 to 1), then sent. */
  sound: number
  /** Whether the studio has been handed the source to listen to. */
  handedOver: boolean
  /** Why the video could not be brought at all. */
  error: string | null
}

const jobs = new Map<string, Bringing>()
/** The files picked in this tab, by source: what a source's page plays from before the video is up, and after. */
const files = new Map<string, File>()
const stops = new Map<string, AbortController>()
const listeners = new Set<() => void>()
let snapshot: Bringing[] = []

function changed() {
  snapshot = [...jobs.values()]
  for (const listener of listeners) listener()
}

function set(key: string, change: Partial<Bringing>) {
  const job = jobs.get(key)
  if (!job) return
  jobs.set(key, { ...job, ...change })
  changed()
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const bringing = () => snapshot

/** The file this tab holds for a source, if the creator picked it here. */
export const localFile = (sourceId: string) => files.get(sourceId) ?? null

/* An address the page's player can play a held file from. Made once per
   file and kept here, not in a component: it has to outlive the page that
   first asked for it, and is given back when the file is let go. */
const urls = new Map<string, string>()

export function localUrl(sourceId: string): string | null {
  const file = files.get(sourceId)
  if (!file) return null
  let url = urls.get(sourceId)
  if (!url) {
    url = URL.createObjectURL(file)
    urls.set(sourceId, url)
  }
  return url
}

function hold(sourceId: string, file: File) {
  if (files.get(sourceId) === file) return
  letGo(sourceId)
  files.set(sourceId, file)
}

function letGo(sourceId: string) {
  const url = urls.get(sourceId)
  if (url) URL.revokeObjectURL(url)
  urls.delete(sourceId)
  files.delete(sourceId)
}

/* The source whose page this tab is going to, straight from bringing its
   video. That page reads it to show where the video stands from the first
   moment, before the studio has answered (components/clipper/source-desk.tsx,
   DeskLoading), and takes it back once it is shown. */
let going: string | null = null

export function goingTo(sourceId: string | null) {
  if (going === sourceId) return
  going = sourceId
  changed()
}

/** What is on its way for the source this tab is going to, if it is going to one. */
export const goingToJob = () => (going ? (snapshot.find((job) => job.sourceId === going) ?? null) : null)

/** Whether anything is still on its way: the tab should not be closed. */
export const busy = () => snapshot.some((job) => !job.error && (!job.videoDone || !job.handedOver) && !(job.videoError && job.handedOver))

const words = (error: unknown, fallback: string) =>
  error instanceof UploadError || error instanceof SoundError ? error.message : (console.error("clipper:", error), fallback)

const cancelled = (error: unknown) => error instanceof DOMException && error.name === "AbortError"

export type Asked = { note: string; longestSeconds: Longest }

/* Brings `file`. Returns once the studio has opened a source for it (its
   id, to go to its page), or with the refusal when it will not take the
   video. The sending goes on after this returns. */
export async function bring(file: File, asked: Asked): Promise<{ ok: true; sourceId: string } | { ok: false; message: string }> {
  const early = refusalForSource(file)
  if (early) return { ok: false, message: early }
  const measured = await measure(file)
  const refusal = refusalForSource(file, measured.durationMs)
  if (refusal) return { ok: false, message: refusal }

  const key = crypto.randomUUID()
  const stop = new AbortController()
  let opened: OpenSourceResponse
  try {
    opened = await api<OpenSourceResponse>("/api/clipper/sources", {
      method: "POST",
      signal: stop.signal,
      body: JSON.stringify({ filename: file.name, mime: file.type, bytes: file.size, ...measured, ...asked }),
    })
  } catch (error) {
    return { ok: false, message: words(error, "The studio could not take the video. Try again.") }
  }
  const { sourceId, upload } = opened
  hold(sourceId, file)
  stops.set(key, stop)
  jobs.set(key, {
    key,
    sourceId,
    title: titleFromFilename(file.name),
    bytes: file.size,
    durationMs: measured.durationMs ?? null,
    video: 0,
    videoDone: false,
    videoError: null,
    sound: 0,
    handedOver: false,
    error: null,
  })
  changed()

  void sendVideo(key, upload, file, stop.signal)
  void sendSound(key, sourceId, file, stop)
  return { ok: true, sourceId }
}

async function sendVideo(key: string, plan: Plan, file: File, signal: AbortSignal) {
  try {
    await sendToPlan(plan, file, file.type, (fraction) => set(key, { video: fraction }), signal)
    set(key, { video: 1, videoDone: true })
    settle(key)
  } catch (error) {
    if (cancelled(error) || signal.aborted) return
    set(key, { videoError: words(error, "The video stopped on its way up.") })
  }
}

async function sendSound(key: string, sourceId: string, file: File, stop: AbortController) {
  const { signal } = stop
  try {
    // Taking the sound out is most of the wait; sending it is the last tenth.
    const sound = await takeSound(file, (fraction) => set(key, { sound: fraction * 0.9 }), signal)
    const plan = await api<Plan>(`/api/clipper/sources/${sourceId}/audio`, {
      method: "POST",
      signal,
      body: JSON.stringify({ mime: sound.mime, bytes: sound.blob.size }),
    })
    await sendToPlan(plan, sound.blob, sound.mime, (fraction) => set(key, { sound: 0.9 + fraction * 0.1 }), signal)
    await api(`/api/clipper/sources/${sourceId}/listen`, { method: "POST", signal })
    // Writing the talk down has been paid for.
    creditsChanged()
    set(key, { sound: 1, handedOver: true })
    settle(key)
  } catch (error) {
    if (cancelled(error) || signal.aborted) return
    // Without its sound a video is of no use to the Clipper: it is not kept.
    stop.abort()
    letGo(sourceId)
    set(key, { error: words(error, "The sound of the video could not be sent to the studio. Try again.") })
    void deleteSourceAction(sourceId).catch(() => {})
  }
}

/* A job with nothing left to do can no longer be stopped. It is kept all
   the same, and so is the file: the source's page reads from the job that
   the video is up and the talk handed over, in the moments before the
   studio's own answer says so. */
function settle(key: string) {
  const job = jobs.get(key)
  if (!job || !job.videoDone || !job.handedOver) return
  stops.delete(key)
}

/** Whether a job has nothing left to do: the video is up and the talk is handed over. */
export const arrived = (job: Bringing) => !job.error && job.videoDone && job.handedOver

/** Stops what is on its way for a source and forgets it: the creator deleted the video. */
export function forget(sourceId: string) {
  for (const job of jobs.values()) {
    if (job.sourceId !== sourceId) continue
    stops.get(job.key)?.abort()
    stops.delete(job.key)
    jobs.delete(job.key)
  }
  letGo(sourceId)
  changed()
}

/** Puts away a job that failed, once the creator has read why. */
export function dismiss(key: string) {
  jobs.delete(key)
  stops.delete(key)
  changed()
}

/* Sends the video of a source again: its first upload never finished, or
   stopped. The source keeps what was heard and its clips. Resolves when
   the studio has agreed to take it, with the refusal when it will not. */
export async function sendVideoAgain(sourceId: string, file: File): Promise<{ ok: true } | { ok: false; message: string }> {
  const refusal = refusalForSource(file)
  if (refusal) return { ok: false, message: refusal }
  const measured = await measure(file)
  const stop = new AbortController()
  let plan: Plan
  try {
    const answer = await api<{ upload: Plan }>(`/api/clipper/sources/${sourceId}/video`, {
      method: "POST",
      signal: stop.signal,
      body: JSON.stringify({ filename: file.name, mime: file.type, bytes: file.size, ...measured }),
    })
    plan = answer.upload
  } catch (error) {
    return { ok: false, message: words(error, "The studio could not take the video. Try again.") }
  }
  // An earlier try from this tab keeps its place, since its sound may still be on its way; anything else for the source is put away.
  const before = [...jobs.values()].find((job) => job.sourceId === sourceId && !job.error)
  for (const job of [...jobs.values()]) if (job.sourceId === sourceId && job !== before) dismiss(job.key)
  const key = before?.key ?? crypto.randomUUID()
  if (!stops.has(key)) stops.set(key, stop)
  const { signal } = stops.get(key) ?? stop
  hold(sourceId, file)
  jobs.set(key, {
    key,
    sourceId,
    title: titleFromFilename(file.name),
    bytes: file.size,
    durationMs: measured.durationMs ?? null,
    video: 0,
    videoDone: false,
    videoError: null,
    sound: before?.sound ?? 1,
    handedOver: before?.handedOver ?? true,
    error: null,
  })
  changed()
  void sendVideo(key, plan, file, signal)
  return { ok: true }
}

/** Uses a file the creator picked to play a source from, without sending it anywhere. */
export function playFrom(sourceId: string, file: File) {
  hold(sourceId, file)
  changed()
}
