/* What a file is, read from its first bytes: never from its name or from
   what the browser called it. Also an image's dimensions, which every
   image format keeps near its start. */

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end))
const starts = (bytes: Uint8Array, ...signature: number[]) => signature.every((byte, index) => bytes[index] === byte)

/** The type the bytes say they are, among those the studio takes. */
export function sniffMime(bytes: Uint8Array): string | null {
  if (starts(bytes, 0xff, 0xd8, 0xff)) return "image/jpeg"
  if (starts(bytes, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png"
  if (ascii(bytes, 0, 4) === "GIF8") return "image/gif"
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp"
  const box = ascii(bytes, 4, 8)
  if (box === "ftyp") return ascii(bytes, 8, 12).startsWith("qt") ? "video/quicktime" : "video/mp4"
  // Older QuickTime files open with one of these boxes and no "ftyp".
  if (["moov", "mdat", "wide", "free", "skip"].includes(box)) return "video/quicktime"
  // WebM, which the studio takes only as the sound of a Clipper source.
  if (starts(bytes, 0x1a, 0x45, 0xdf, 0xa3)) return "audio/webm"
  return null
}

/** MP4 and MOV share a container; a phone's .mov is often declared either way. Sound alone in that container (M4A) opens the same way. */
export function mimesAgree(declared: string, sniffed: string) {
  const video = ["video/mp4", "video/quicktime"]
  return declared === sniffed || ([...video, "audio/mp4"].includes(declared) && video.includes(sniffed))
}

export function imageSize(bytes: Uint8Array, mime: string): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    if (mime === "image/png") return { width: view.getUint32(16), height: view.getUint32(20) }
    if (mime === "image/gif") return { width: view.getUint16(6, true), height: view.getUint16(8, true) }
    if (mime === "image/webp") {
      const format = ascii(bytes, 12, 16)
      if (format === "VP8X") {
        return { width: 1 + (view.getUint32(24, true) & 0xffffff), height: 1 + (view.getUint32(27, true) & 0xffffff) }
      }
      if (format === "VP8 ") return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
      if (format === "VP8L") {
        const bits = view.getUint32(21, true)
        return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) }
      }
      return null
    }
    if (mime === "image/jpeg") {
      // Walk the segments to the frame header, which holds the size.
      let offset = 2
      while (offset + 9 < bytes.length) {
        if (bytes[offset] !== 0xff) return null
        const marker = bytes[offset + 1]
        const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
        if (isFrame) return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) }
        offset += 2 + view.getUint16(offset + 2)
      }
    }
  } catch {
    // Fewer bytes than the header needs: no answer.
  }
  return null
}

/** Where a WAV file's samples are and what they are, from its header: null for any other file, or a header that does not add up. */
function wavSamples(bytes: Uint8Array, mime: string) {
  if (mime !== "audio/wav" || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 12) !== "WAVE") return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    let offset = 12
    let format = { pcm: false, byteRate: 0, frameBytes: 0, bits: 0 }
    while (offset + 8 <= bytes.length) {
      const id = ascii(bytes, offset, offset + 4)
      const size = view.getUint32(offset + 4, true)
      if (id === "fmt ") {
        format = {
          pcm: view.getUint16(offset + 8, true) === 1,
          byteRate: view.getUint32(offset + 16, true),
          frameBytes: view.getUint16(offset + 20, true),
          bits: view.getUint16(offset + 22, true),
        }
      }
      if (id === "data") {
        if (format.byteRate === 0) return null
        return { ...format, view, start: offset + 8, length: Math.min(size, bytes.length - offset - 8) }
      }
      offset += 8 + size + (size % 2)
    }
  } catch {
    // Fewer bytes than the header needs: no answer.
  }
  return null
}

/** How long a WAV file plays, from its header: null when that cannot be told. */
export function audioDurationMs(bytes: Uint8Array, mime: string): number | null {
  const sound = wavSamples(bytes, mime)
  return sound && Math.round((sound.length / sound.byteRate) * 1000)
}

/* How loud a WAV file is along its length, for drawing its wave: `count`
   equal stretches, each from 0 (silence) to 100. They are measured against
   the file's own loud stretches and not its single loudest, so one sharp
   sound does not flatten the rest. Null for anything but 16-bit PCM,
   which is what the voice model answers with. */
export function audioLevels(bytes: Uint8Array, mime: string, count: number): number[] | null {
  const sound = wavSamples(bytes, mime)
  if (!sound || !sound.pcm || sound.bits !== 16 || sound.frameBytes === 0) return null
  const { view, start, frameBytes } = sound
  const frames = Math.floor(sound.length / frameBytes)
  const loudness = Array.from({ length: count }, (_, index) => {
    const from = Math.floor((index * frames) / count)
    const to = Math.floor(((index + 1) * frames) / count)
    let sum = 0
    // The first channel speaks for them all.
    for (let frame = from; frame < to; frame++) sum += view.getInt16(start + frame * frameBytes, true) ** 2
    return to > from ? Math.sqrt(sum / (to - from)) : 0
  })
  const loud = [...loudness].sort((a, b) => a - b)[Math.floor((count - 1) * 0.95)]
  return loudness.map((level) => (loud > 0 ? Math.min(100, Math.round((level / loud) * 100)) : 0))
}
