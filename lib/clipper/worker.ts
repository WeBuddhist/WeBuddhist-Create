import "server-only"

import { checkPicks, MAX_STEP_ATTEMPTS, sentences } from "@/lib/clipper/rules"
import {
  claimStep,
  dueSources,
  giveUp,
  keepProposal,
  keepTranscript,
  runsTooLong,
  soundOf,
  triedEnough,
  tryStepLater,
  wordsOfSource,
} from "@/lib/clipper/sources"
import type { Db } from "@/lib/db"
import type { ClipperSourceRow } from "@/lib/db/schema"
import { retryDelayMs } from "@/lib/publish/backoff"
import { proposeClips } from "@/lib/script/agents/clips"
import { mayPass, RunError } from "@/lib/script/agents/run"
import { transcribe, TranscriberBusy } from "@/lib/script/agents/transcribe"
import { scriptModel, transcriber } from "@/lib/script/model"
import * as storage from "@/lib/storage"

/* What happens to a source after the creator lets go of it: its sound is
   written down, and clips are proposed from what was heard.

   `runSource` is started twice over. The route that hands a source over
   starts it at once, after its answer has gone (so a laptop does the work
   too); and where the publish worker's clock runs, `runDueSources` goes
   round every few seconds for whatever nobody is working on: a step
   whose worker died with a deploy, or one waiting to be tried again. The
   lease in `claimStep` is what keeps the two from doing the same step.

   A step that fails because a service was busy is tried again a little
   later, MAX_STEP_ATTEMPTS times in all. One that fails for good says why
   in words for the creator; what actually happened goes to the log. */

/** The services the worker asks, so a test can stand in for them. */
export type Services = {
  transcribe: typeof transcribe
  proposeClips: typeof proposeClips
  /** The names kept with what each made. */
  transcriberName: () => string
  modelName: () => string
}

const real: Services = {
  transcribe,
  proposeClips,
  transcriberName: () => transcriber().name,
  modelName: () => scriptModel().name,
}

/** Whether trying the same thing again a little later could end differently. */
const passing = (error: unknown) => error instanceof TranscriberBusy || mayPass(error)

async function listen(db: Db, source: ClipperSourceRow, services: Services): Promise<boolean> {
  const sound = await soundOf(db, source)
  if (!sound) {
    await giveUp(db, source, "The sound of this video did not arrive. Bring the video again.")
    return false
  }
  const heard = await services.transcribe({ mime: sound.mime, stream: () => storage.stream(sound.storageKey) })
  if (runsTooLong(heard.words)) {
    await giveUp(
      db,
      source,
      "This video runs longer than 75 minutes, which is the most the Clipper takes. Bring a shorter one, or this one in two parts.",
    )
    return false
  }
  return keepTranscript(db, source, { service: services.transcriberName(), words: heard.words, language: heard.language })
}

async function choose(db: Db, source: ClipperSourceRow, services: Services) {
  const words = await wordsOfSource(db, source.userId, source.id)
  if (!words) {
    await giveUp(db, source, "What was heard in this video has been lost. Bring the video again.")
    return
  }
  const all = sentences(words)
  const { picks, usage } = await services.proposeClips({
    sentences: all,
    title: source.title,
    note: source.note || null,
    longestSeconds: source.longestSeconds,
  })
  const proposals = checkPicks(words, all, picks, { longestMs: source.longestSeconds * 1000 })
  await keepProposal(db, source, proposals, { model: services.modelName(), usage })
}

const FAILED = {
  listening: "This video could not be written down. Try again in a little while.",
  choosing: "Clips could not be proposed just now. Ask again in a little while, or mark your own in the transcript.",
} as const

/* Does whatever step `sourceId` is at, and the one after it. Does nothing
   when another worker holds the step or there is none to do. Never
   throws: what became of the step is on the source. */
export async function runSource(db: Db, sourceId: string, services: Services = real): Promise<void> {
  let source: ClipperSourceRow | null = null
  try {
    source = await claimStep(db, sourceId)
    if (!source) return
    if (source.attempts > MAX_STEP_ATTEMPTS) {
      // Taken up again and again without an end: each worker that held it died.
      await giveUp(db, source, FAILED[source.status === "choosing" ? "choosing" : "listening"], { keepSound: true })
      return
    }
    if (source.status === "listening") {
      if (!(await listen(db, source, services))) return
      // Held on from listening: the transcript is kept and the same worker goes on to choose.
      source = { ...source, status: "choosing", attempts: 1 }
    }
    await choose(db, source, services)
  } catch (error) {
    if (!source) {
      console.error(`clipper: could not take up source ${sourceId}`, error)
      return
    }
    const step = source.status === "choosing" ? "choosing" : "listening"
    console.error(`clipper: ${step} failed for source ${source.id} (try ${source.attempts})`, error)
    try {
      if (passing(error) && !triedEnough(source)) await tryStepLater(db, source, retryDelayMs(source.attempts))
      else await giveUp(db, source, error instanceof RunError ? error.message : FAILED[step], { keepSound: passing(error) })
    } catch (again) {
      // The lease runs out and the next pass finds it.
      console.error(`clipper: could not record what became of source ${source.id}`, again)
    }
  }
}

/** One pass of the clock: every source with a step nobody holds, one after another. Returns how many were taken up. */
export async function runDueSources(db: Db, services: Services = real): Promise<number> {
  const due = await dueSources(db)
  for (const id of due) await runSource(db, id, services)
  return due.length
}
