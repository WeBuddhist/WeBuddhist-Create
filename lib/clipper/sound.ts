import { MAX_SOUND_BYTES, SOUND_BITRATE, type SoundMime } from "@/lib/clipper/rules"

/* The browser's part in hearing a talk: it takes the sound out of the
   video the creator picked, as a small file of speech, so that the studio
   is sent some fourteen megabytes for an hour and not the four gigabytes
   the video may be. Nothing leaves the creator's computer here; the file
   is read where it is.

   Three ways are tried, in this order: speech-sized Opus in a WebM file;
   speech-sized AAC in an MP4 file, for a browser that cannot make Opus;
   and last the video's own sound copied out as it is, which needs no
   encoder at all and is larger. A browser that can do none of them is
   told so in words.

   The library that reads and writes the files (Mediabunny) is fetched
   only when a video is picked. */

/** A failure with words for the creator. */
export class SoundError extends Error {}

export type TakenSound = { blob: Blob; mime: SoundMime }

type Attempt = { mime: SoundMime; container: "webm" | "mp4"; codec?: "opus" | "aac" }

const ATTEMPTS: Attempt[] = [
  { mime: "audio/webm", container: "webm", codec: "opus" },
  { mime: "audio/mp4", container: "mp4", codec: "aac" },
  { mime: "audio/mp4", container: "mp4" },
]

/* Takes the sound out of `file`. `onProgress` is told how far along it
   is, from 0 to 1. Throws SoundError when the video has no sound, or this
   browser can neither read it nor copy it. */
export async function takeSound(file: File, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<TakenSound> {
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, Quality, WebMOutputFormat } =
    await import("mediabunny")
  let lastFailure: unknown

  for (const attempt of ATTEMPTS) {
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError")
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
    try {
      if (!(await input.getPrimaryAudioTrack())) throw new SoundError("This video has no sound, so there is nothing to make clips from.")
      const target = new BufferTarget()
      const output = new Output({ format: attempt.container === "webm" ? new WebMOutputFormat() : new Mp4OutputFormat(), target })
      const conversion = await Conversion.init({
        input,
        output,
        tracks: "primary",
        video: { discard: true },
        audio: attempt.codec
          ? { codec: attempt.codec, numberOfChannels: 1, quality: new Quality({ bitrate: SOUND_BITRATE }), forceTranscode: true }
          : // Copied as it is: no decoder or encoder is asked of the browser.
            {},
        showWarnings: false,
      })
      if (!conversion.isValid) continue
      conversion.onProgress = (fraction) => onProgress(Math.min(1, Math.max(0, fraction)))
      const stop = () => void conversion.cancel()
      signal.addEventListener("abort", stop, { once: true })
      try {
        await conversion.execute()
      } finally {
        signal.removeEventListener("abort", stop)
      }
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError")
      const buffer = target.buffer
      if (!buffer || buffer.byteLength === 0) continue
      if (buffer.byteLength > MAX_SOUND_BYTES) {
        // Only the copy can be this large; a smaller one needs an encoder this browser lacks.
        lastFailure = new SoundError("This browser cannot prepare the sound of a video this long. Try it in Chrome or Edge on a computer.")
        continue
      }
      onProgress(1)
      return { blob: new Blob([buffer], { type: attempt.mime }), mime: attempt.mime }
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === "AbortError"))
        throw new DOMException("Cancelled", "AbortError")
      if (error instanceof SoundError) throw error
      // This way did not work here; the next may.
      lastFailure = error
    } finally {
      input.dispose()
    }
  }

  if (lastFailure instanceof SoundError) throw lastFailure
  if (lastFailure) console.error("clipper: the sound could not be taken out of the video", lastFailure)
  throw new SoundError(
    "This browser could not read the sound of that video. Try it in Chrome or Edge on a computer, or try another copy of the video.",
  )
}
