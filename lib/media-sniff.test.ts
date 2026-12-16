import { describe, expect, it } from "vitest"

import { refusalFor } from "@/lib/media-rules"
import { audioDurationMs, imageSize, mimesAgree, sniffMime } from "@/lib/media-sniff"
import { wav } from "@/tests/wav"

const png = (width: number, height: number) => {
  const bytes = Buffer.alloc(32)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes)
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

describe("reading a file's first bytes", () => {
  it("names the type from the bytes, not the name", () => {
    expect(sniffMime(png(1, 1))).toBe("image/png")
    expect(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("image/jpeg")
    expect(sniffMime(Buffer.from("GIF89a      "))).toBe("image/gif")
    expect(sniffMime(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp")
    expect(sniffMime(Buffer.from("\0\0\0\x18ftypmp42\0\0\0\0"))).toBe("video/mp4")
    expect(sniffMime(Buffer.from("\0\0\0\x14ftypqt  \0\0\0\0"))).toBe("video/quicktime")
    expect(sniffMime(Buffer.from("#!/bin/sh\nrm -rf /\n"))).toBeNull()
  })

  it("lets a phone's MOV pass as MP4 and nothing else cross over", () => {
    expect(mimesAgree("video/mp4", "video/quicktime")).toBe(true)
    expect(mimesAgree("image/png", "image/jpeg")).toBe(false)
  })

  it("reads an image's size from its header", () => {
    expect(imageSize(png(1920, 1080), "image/png")).toEqual({ width: 1920, height: 1080 })
    const gif = Buffer.from("GIF89a\0\0\0\0")
    gif.writeUInt16LE(320, 6)
    gif.writeUInt16LE(240, 8)
    expect(imageSize(gif, "image/gif")).toEqual({ width: 320, height: 240 })
    // A JPEG: start, one application segment, then the frame header.
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x03, 0x20, 0, 0, 0,
    ])
    expect(imageSize(jpeg, "image/jpeg")).toEqual({ width: 800, height: 600 })
    expect(imageSize(Buffer.from([0xff, 0xd8, 0xff]), "image/jpeg")).toBeNull()
  })

  it("reads how long a WAV plays from its header, and gives no answer for anything else", () => {
    expect(audioDurationMs(wav(2_500), "audio/wav")).toBe(2_500)
    expect(audioDurationMs(wav(0), "audio/wav")).toBe(0)
    // A file cut short plays for as long as the bytes it has.
    expect(audioDurationMs(wav(2_000).slice(0, 44 + 48_000), "audio/wav")).toBe(1_000)
    expect(audioDurationMs(wav(2_000), "audio/mpeg")).toBeNull()
    expect(audioDurationMs(Buffer.from("RIFF\0\0\0\0WAVE"), "audio/wav")).toBeNull()
    expect(audioDurationMs(Buffer.from("ID3\x04\0\0\0\0\0\0"), "audio/wav")).toBeNull()
  })

  it("refuses what the studio does not store", () => {
    expect(refusalFor({ type: "application/pdf", size: 10 })).toMatch(/takes JPEG/)
    expect(refusalFor({ type: "image/png", size: 0 })).toMatch(/empty/)
    expect(refusalFor({ type: "image/png", size: 21_000_000 })).toMatch(/up to 20 MB/)
    expect(refusalFor({ type: "video/mp4", size: 500_000_000 })).toBeNull()
  })
})
