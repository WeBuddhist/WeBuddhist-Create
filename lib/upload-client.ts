import { refusalFor, type MediaView } from "@/lib/media-rules"

/* The browser's side of an upload: measure the file, ask the studio where
   to send it, send it straight to the bucket (whole, or in parts for a
   large one), then ask the studio to check it. See lib/media.ts for the
   other side.

   `uploadFile` is all of that for a file that goes on a post. The Clipper
   asks for its own plans (a video, and the sound taken out of it:
   lib/clipper/bring.ts) and sends against them with `sendToPlan`. */

export type Plan = {
  assetId: string
  upload: { type: "single"; url: string } | { type: "multipart"; partBytes: number; partCount: number }
}

/** A refusal or failure with words for the creator. */
export class UploadError extends Error {}

export async function api<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json" } })
  const body = (await response.json().catch(() => ({}))) as T & { message?: string }
  if (!response.ok) throw new UploadError(body.message ?? `The studio could not take the upload (${response.status}).`)
  return body
}

/** Width, height and length as the browser sees them. Advice only: a file
    the browser cannot open still uploads, with nothing measured. */
export async function measure(file: File): Promise<{ width?: number; height?: number; durationMs?: number }> {
  try {
    if (file.type.startsWith("image/")) {
      const bitmap = await createImageBitmap(file)
      const size = { width: bitmap.width, height: bitmap.height }
      bitmap.close()
      return size
    }
    const url = URL.createObjectURL(file)
    try {
      return await new Promise((resolve) => {
        const video = document.createElement("video")
        const done = (value: { width?: number; height?: number; durationMs?: number }) => resolve(value)
        video.preload = "metadata"
        video.onloadedmetadata = () =>
          done({
            width: video.videoWidth || undefined,
            height: video.videoHeight || undefined,
            durationMs: Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : undefined,
          })
        video.onerror = () => done({})
        setTimeout(() => done({}), 8_000)
        video.src = url
      })
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    return {}
  }
}

/** How long an upload may go without a byte moving before it is given up as stalled. */
const STALL_MS = 60_000

/** One PUT with progress, which `fetch` cannot report for an upload. */
function put(url: string, body: Blob, type: string | null, onProgress: (sent: number) => void, signal: AbortSignal) {
  return new Promise<string | null>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Upload cancelled", "AbortError"))
    const request = new XMLHttpRequest()
    // A line that goes quiet without closing would otherwise leave the upload waiting for ever.
    let stalled = false
    let watch: ReturnType<typeof setTimeout> | undefined
    const moving = () => {
      clearTimeout(watch)
      watch = setTimeout(() => {
        stalled = true
        request.abort()
      }, STALL_MS)
    }
    const stop = () => request.abort()
    const over = () => {
      clearTimeout(watch)
      signal.removeEventListener("abort", stop)
    }
    request.open("PUT", url)
    if (type) request.setRequestHeader("Content-Type", type)
    request.upload.onprogress = (event) => {
      moving()
      onProgress(event.loaded)
    }
    request.onload = () => {
      over()
      if (request.status >= 200 && request.status < 300) resolve(request.getResponseHeader("ETag"))
      else reject(new UploadError(`Storage refused the upload (${request.status}).`))
    }
    request.onerror = () => {
      over()
      reject(new UploadError("The connection dropped during the upload."))
    }
    request.onabort = () => {
      over()
      reject(
        stalled
          ? new UploadError("The upload stopped moving. Check your connection and try again.")
          : new DOMException("Upload cancelled", "AbortError"),
      )
    }
    signal.addEventListener("abort", stop, { once: true })
    moving()
    request.send(body)
  })
}

const PARALLEL = 4
const TRIES = 3

/* Sends `file` to where `plan` says, whole or in parts, and has the studio
   check it. `type` is what the file is announced as: the plan was made
   for it. On a failure the upload is left as it is, for the caller to
   say what becomes of it. */
export async function sendToPlan(
  plan: Plan,
  file: Blob,
  type: string,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<MediaView> {
  let parts: { partNumber: number; etag: string }[] | undefined
  if (plan.upload.type === "single") {
    await put(plan.upload.url, file, type, (sent) => onProgress(sent / file.size), signal)
  } else {
    const { partCount, partBytes } = plan.upload
    const sent = new Array<number>(partCount).fill(0)
    const report = () => onProgress(sent.reduce((sum, bytes) => sum + bytes, 0) / file.size)
    parts = []
    let next = 1
    // A few workers take parts off one queue. Addresses are asked for
    // just before they are used, so none goes stale on a slow line.
    const worker = async () => {
      while (next <= partCount) {
        const partNumber = next++
        const slice = file.slice((partNumber - 1) * partBytes, partNumber * partBytes)
        for (let attempt = 1; ; attempt++) {
          try {
            const { parts: signed } = await api<{ parts: { partNumber: number; url: string }[] }>(
              `/api/media/uploads/${plan.assetId}/parts`,
              { method: "POST", signal, body: JSON.stringify({ partNumbers: [partNumber] }) },
            )
            const etag = await put(signed[0].url, slice, null, (bytes) => ((sent[partNumber - 1] = bytes), report()), signal)
            if (!etag)
              throw new UploadError(
                "Storage did not confirm a part of the upload. (The bucket's CORS settings must expose the ETag header.)",
              )
            parts!.push({ partNumber, etag })
            break
          } catch (error) {
            if (signal.aborted || attempt === TRIES) throw error
            sent[partNumber - 1] = 0
            await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
          }
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, partCount) }, worker))
  }
  const { media } = await api<{ media: MediaView }>(`/api/media/uploads/${plan.assetId}/complete`, {
    method: "POST",
    signal,
    body: JSON.stringify({ parts }),
  })
  return media
}

export async function uploadFile(file: File, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<MediaView> {
  const refusal = refusalFor(file)
  if (refusal) throw new UploadError(refusal)

  const measured = await measure(file)
  const plan = await api<Plan>("/api/media/uploads", {
    method: "POST",
    signal,
    body: JSON.stringify({ filename: file.name, mime: file.type, bytes: file.size, ...measured }),
  })

  try {
    return await sendToPlan(plan, file, file.type, onProgress, signal)
  } catch (error) {
    // Do not leave a half-sent file behind. Housekeeping would get it in a day anyway.
    void fetch(`/api/media/uploads/${plan.assetId}`, { method: "DELETE" }).catch(() => {})
    throw error
  }
}
