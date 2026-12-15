/* What the studio will store, before any network has its say. Safe to
   import in the browser: the upload button and the server check the same
   list. Each network then has its own, tighter limits (lib/publish). */

export const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const
export const VIDEO_MIMES = ["video/mp4", "video/quicktime"] as const
/** Sound the studio makes (a story's voice-over); never uploaded, and never on a post. */
export const AUDIO_MIMES = ["audio/wav", "audio/mpeg"] as const

export const MAX_IMAGE_BYTES = 20_000_000
export const MAX_VIDEO_BYTES = 1_000_000_000
/** Everything one creator may keep in the studio at once. */
export const STORAGE_QUOTA_BYTES = 5_000_000_000
/** The most files on one post. Networks allow fewer. */
export const MAX_MEDIA_PER_POST = 10

/** Up to this size a file goes up in one request; above it, in parts. */
export const SINGLE_UPLOAD_MAX_BYTES = 32_000_000
export const PART_BYTES = 8_000_000

export const ACCEPT = [...IMAGE_MIMES, ...VIDEO_MIMES].join(",")

export function mediaKindOf(mime: string): "image" | "video" | null {
  if ((IMAGE_MIMES as readonly string[]).includes(mime)) return "image"
  if ((VIDEO_MIMES as readonly string[]).includes(mime)) return "video"
  return null
}

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000).toLocaleString("en")} MB`

/** Why the studio will not take this file, or null when it will. */
export function refusalFor(file: { type: string; size: number }): string | null {
  const kind = mediaKindOf(file.type)
  if (!kind) return "The studio takes JPEG, PNG, WebP and GIF images, and MP4 and MOV video."
  if (file.size === 0) return "That file is empty."
  const limit = kind === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES
  if (file.size > limit)
    return `${kind === "image" ? "Images" : "Videos"} can be up to ${megabytes(limit)}; this one is ${megabytes(file.size)}.`
  return null
}

/** What a post or the composer knows about one file. */
/** What a file is. Sound is made by the studio for a story's voice-over; it is never uploaded and never on a post. */
export type MediaKind = "image" | "video" | "audio"

/** Whether a file can go on a post: a picture or a video, never a sound. */
export const postable = <T extends { kind: MediaKind }>(item: T): item is T & { kind: "image" | "video" } => item.kind !== "audio"

export type MediaView = {
  id: string
  kind: MediaKind
  mime: string
  bytes: number
  width: number | null
  height: number | null
  durationMs: number | null
  filename: string
  /** A link to show it with, good for an hour. Null where storage is not set up. */
  url: string | null
  altText: string | null
}
