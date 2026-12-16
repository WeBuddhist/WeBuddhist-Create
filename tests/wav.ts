/* A stand-in sound file for the tests: a WAV of `ms` milliseconds of
   silence, 16-bit mono at 24 kHz, the shape the voice model's WAV has.
   Its header is what the studio reads a clip's length from. */
export function wav(ms: number): Uint8Array {
  const sampleRate = 24_000
  const byteRate = sampleRate * 2
  const dataBytes = Math.round((byteRate * ms) / 1000)
  const bytes = Buffer.alloc(44 + dataBytes)
  bytes.write("RIFF", 0, "ascii")
  bytes.writeUInt32LE(36 + dataBytes, 4)
  bytes.write("WAVE", 8, "ascii")
  bytes.write("fmt ", 12, "ascii")
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20) // PCM
  bytes.writeUInt16LE(1, 22) // mono
  bytes.writeUInt32LE(sampleRate, 24)
  bytes.writeUInt32LE(byteRate, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write("data", 36, "ascii")
  bytes.writeUInt32LE(dataBytes, 40)
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}
