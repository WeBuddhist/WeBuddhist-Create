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
  return null
}

/** MP4 and MOV share a container; a phone's .mov is often declared either way. */
export function mimesAgree(declared: string, sniffed: string) {
  const video = ["video/mp4", "video/quicktime"]
  return declared === sniffed || (video.includes(declared) && video.includes(sniffed))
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

/** How long a WAV file plays, from its header: null for any other file, or a header that does not add up. */
export function audioDurationMs(bytes: Uint8Array, mime: string): number | null {
  if (mime !== "audio/wav" || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 12) !== "WAVE") return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    let offset = 12
    let byteRate = 0
    while (offset + 8 <= bytes.length) {
      const id = ascii(bytes, offset, offset + 4)
      const size = view.getUint32(offset + 4, true)
      if (id === "fmt ") byteRate = view.getUint32(offset + 16, true)
      if (id === "data") {
        if (byteRate === 0) return null
        const dataBytes = Math.min(size, bytes.length - offset - 8)
        return Math.round((dataBytes / byteRate) * 1000)
      }
      offset += 8 + size + (size % 2)
    }
  } catch {
    // Fewer bytes than the header needs: no answer.
  }
  return null
}
