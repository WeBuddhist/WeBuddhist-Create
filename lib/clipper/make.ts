import { cueAt, layout } from "@/lib/clipper/captions"
import { CLIP_MIME, type CaptionPlan, type RenderPlan } from "@/lib/clipper/rules"

/* The browser makes the clip: it reads the stretch of the video between
   the clip's two times from the file the creator holds, shapes the
   picture as the plan says (lib/clipper/rules.ts, renderPlan) and writes
   an MP4 with H.264 picture and AAC sound, which every network takes.
   Nothing is sent anywhere from here; the finished file is handed back to
   be uploaded like any other.

   A clip with captions has them written on every frame as it passes, by
   the browser's own text drawing, which sets Tibetan and every other
   script the way the pages do.

   The decoding and encoding are the browser's own (WebCodecs), so it is
   quick where the computer has a video chip and unavailable in a browser
   without them. The library that reads and writes the files (Mediabunny)
   is fetched only when a clip is made. */

/** A failure with words for the creator. */
export class MakeError extends Error {}

const CANNOT = "This browser cannot make clips. Try it in Chrome or Edge on a computer."

/* Makes the clip `plan` describes from `file`. `onProgress` is told how
   far along it is, from 0 to 1. Throws MakeError when this browser cannot
   read the video or cannot encode. */
export async function makeClip(file: Blob, plan: RenderPlan, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<Blob> {
  if (typeof VideoEncoder === "undefined") throw new MakeError(CANNOT)
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, Quality } = await import("mediabunny")
  type VideoOptions = NonNullable<Parameters<typeof Conversion.init>[0]["video"]>

  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    if (!(await input.getPrimaryVideoTrack())) throw new MakeError("That file has no picture to make a clip from.")
    const target = new BufferTarget()
    // The index at the front, so the clip starts playing before it has all arrived.
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target })

    // A clip that is only cut and cropped is left to the library; one with a backdrop or captions is drawn here, frame by frame.
    const drawn = plan.backdrop || plan.captions ? await painter(plan) : null
    const picture: VideoOptions = {
      // For a backdrop the library only crops: what is kept comes at its own size, and is placed on the clip here.
      ...(plan.backdrop
        ? { crop: plan.crop ?? undefined }
        : { width: plan.width, height: plan.height, fit: plan.crop ? "cover" : "fill", crop: plan.crop ?? undefined }),
      ...(drawn ? { process: drawn, processedWidth: plan.width, processedHeight: plan.height } : {}),
    }

    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      trim: { start: plan.startSeconds, end: plan.endSeconds },
      video: {
        ...picture,
        codec: "avc",
        quality: new Quality({ bitrate: plan.videoBitrate }),
        // A clip is short and is cut again by the networks: a key frame every two seconds keeps it easy to seek.
        keyFrameInterval: 2,
        forceTranscode: true,
        // A phone's sideways video is turned upright in the picture itself, not by a note in the file.
        allowTransformationMetadata: false,
      },
      audio: { codec: "aac", quality: new Quality({ bitrate: plan.soundBitrate }), forceTranscode: true },
      showWarnings: false,
    })
    if (!conversion.isValid) {
      console.error("clipper: the clip cannot be made here", conversion.discardedTracks)
      throw new MakeError(CANNOT)
    }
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
    if (!buffer || buffer.byteLength === 0) throw new MakeError("The clip came out empty. Try making it again.")
    onProgress(1)
    return new Blob([buffer], { type: CLIP_MIME })
  } catch (error) {
    if (signal.aborted || (error instanceof DOMException && error.name === "AbortError")) throw new DOMException("Cancelled", "AbortError")
    if (error instanceof MakeError) throw error
    console.error("clipper: the clip could not be made", error)
    throw new MakeError("The clip could not be made from that video in this browser. Try it in Chrome or Edge on a computer.")
  } finally {
    input.dispose()
  }
}

/** A frame of the video as the library hands it over: already turned, cropped and sized where the plan asked for that, and timed from the clip's start. */
type Frame = { displayWidth: number; displayHeight: number; timestamp: number; draw: (...args: never[]) => void }
type Pencil = OffscreenCanvasRenderingContext2D
type Draw = (
  to: Pencil,
  sx: number,
  sy: number,
  sWidth: number,
  sHeight: number,
  dx: number,
  dy: number,
  dWidth: number,
  dHeight: number,
) => void

/* What is done to every frame of a clip that is drawn here: the picture
   first (on its blurred backdrop, or as it comes), then the caption of
   that moment over it. One canvas is drawn on again and again. */
async function painter(plan: RenderPlan) {
  const canvas = new OffscreenCanvas(plan.width, plan.height)
  const context = canvas.getContext("2d", { alpha: false })
  if (!context) throw new MakeError(CANNOT)
  const backdrop = plan.backdrop ? onBackdrop(plan, context) : null
  const write = plan.captions ? await captionWriter(plan.captions, context, plan.width) : null

  return (sample: Frame) => {
    if (backdrop) backdrop(sample)
    else (sample.draw.bind(sample) as Draw)(context, 0, 0, sample.displayWidth, sample.displayHeight, 0, 0, plan.width, plan.height)
    write?.(sample.timestamp * 1000)
    return canvas
  }
}

/* The picture (all of it, or the part the plan keeps) set on a blurred
   copy of itself. Each frame is drawn three times: small, to throw the
   detail away; that small copy stretched over the whole clip and darkened
   a little; and the picture itself across the middle. Stretching a small
   copy is the blur, so this works in a browser whose canvas has no blur
   filter; one that has it softens the copy further. */
function onBackdrop(plan: RenderPlan, context: Pencil) {
  const small = new OffscreenCanvas(72, Math.round((72 * plan.height) / plan.width))
  const pencil = small.getContext("2d", { alpha: false })
  if (!pencil) throw new MakeError(CANNOT)
  const softens = "filter" in context

  return (sample: Frame) => {
    const draw = sample.draw.bind(sample) as Draw
    const { displayWidth: width, displayHeight: height } = sample
    // The middle of the picture, in the clip's own proportions, fills the small copy.
    const across = Math.min(width, (height * plan.width) / plan.height)
    const down = Math.min(height, (width * plan.height) / plan.width)
    draw(pencil, (width - across) / 2, (height - down) / 2, across, down, 0, 0, small.width, small.height)

    context.imageSmoothingQuality = "high"
    if (softens) context.filter = `blur(${Math.round(plan.width / 45)}px)`
    // Drawn a little over the edges, so the blur has picture to draw on there and not black.
    const over = softens ? plan.width / 20 : 0
    context.drawImage(small, -over, -over, plan.width + over * 2, plan.height + over * 2)
    if (softens) context.filter = "none"
    context.fillStyle = "rgb(0 0 0 / 0.35)"
    context.fillRect(0, 0, plan.width, plan.height)

    // All of it, as wide as the clip (or as tall, for a picture taller than the clip).
    const scale = Math.min(plan.width / width, plan.height / height)
    const shownWidth = width * scale
    const shownHeight = height * scale
    draw(context, 0, 0, width, height, (plan.width - shownWidth) / 2, (plan.height - shownHeight) / 2, shownWidth, shownHeight)
  }
}

const TIBETAN = /[\u0f00-\u0fff]/
/** How long the fonts are waited for before the captions are written in whatever the browser has. */
const FONT_WAIT_MS = 8000

/* The letters captions are written in: the studio's own (its Tibetan one
   after its Latin one, so each script finds its letters), then whatever
   the device has for the scripts the studio carries no font for. */
function families() {
  const root = getComputedStyle(document.documentElement)
  const own = ["--font-sans", "--font-noto-serif-tibetan"].map((name) => root.getPropertyValue(name).trim()).filter(Boolean)
  return [...own, "system-ui", "sans-serif"].join(", ")
}

/* Writes the caption of a moment on the frame: white words on a dark
   plate with rounded corners, in the middle of the clip's width. How a
   caption falls into lines is worked out once, the first time it shows.
   Tibetan is given more room between its lines, for the letters stacked
   under one another. */
async function captionWriter(captions: CaptionPlan, context: Pencil, width: number) {
  const named = families()
  const font = (size: number) => `600 ${size}px ${named}`
  // The studio's fonts are fetched a script at a time, when first needed: here, for the words of this clip.
  const words = captions.cues.map((cue) => cue.text).join(" ")
  await Promise.race([
    document.fonts.load(font(captions.fontSize), words).catch(() => []),
    new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
  ])

  type Set = { lines: string[]; size: number; widest: number }
  const sets = new Map<number, Set>()
  const setOf = (cue: { key: number; text: string }): Set => {
    const before = sets.get(cue.key)
    if (before) return before
    context.font = font(captions.fontSize)
    const { lines, scale } = layout(cue.text, (text) => context.measureText(text).width, captions.maxWidth)
    const size = Math.max(8, Math.floor(captions.fontSize * scale))
    context.font = font(size)
    const set = { lines, size, widest: Math.max(0, ...lines.map((line) => context.measureText(line).width)) }
    sets.set(cue.key, set)
    return set
  }

  return (ms: number) => {
    const cue = cueAt(captions.cues, ms)
    if (!cue) return
    const { lines, size, widest } = setOf(cue)
    if (lines.length === 0) return
    const lineHeight = size * (TIBETAN.test(cue.text) ? 1.7 : 1.3)
    const padX = size * 0.5
    const padY = size * 0.3
    const plateWidth = widest + padX * 2
    const plateHeight = lines.length * lineHeight + padY * 2
    const left = (width - plateWidth) / 2
    const top = captions.anchor === "middle" ? captions.y - plateHeight / 2 : captions.y - plateHeight

    context.fillStyle = "rgb(0 0 0 / 0.62)"
    if ("roundRect" in context) {
      context.beginPath()
      context.roundRect(left, top, plateWidth, plateHeight, size * 0.3)
      context.fill()
    } else (context as Pencil).fillRect(left, top, plateWidth, plateHeight)

    context.font = font(size)
    context.fillStyle = "#fff"
    context.textAlign = "center"
    context.textBaseline = "middle"
    lines.forEach((line, at) => context.fillText(line, width / 2, top + padY + lineHeight * (at + 0.5)))
  }
}
