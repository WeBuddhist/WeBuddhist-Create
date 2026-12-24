import "server-only"
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto"

/* Sealing for secrets the studio keeps for a creator: a network's access
   and refresh tokens in the database, the short-lived state of a sign-in
   round trip in a cookie, and in another cookie the sign-in a network
   gave in exchange for the studio's own (lib/publish/session-connect.ts).

   AES-256-GCM under a key derived from TOKEN_ENCRYPTION_KEY, one derived
   key per purpose, so a token can never be opened as a cookie or the other
   way round. Every sealed value is also bound to a `context` (the account
   row's id, say): opened with any other context it fails, so a ciphertext
   copied from one row to another is useless.

   Format: v1.<iv>.<tag>.<ciphertext>, each part base64url. */

export type Purpose = "tokens" | "oauth-state" | "connect-link"

const keys = new Map<Purpose, Buffer>()

function keyFor(purpose: Purpose) {
  const cached = keys.get(purpose)
  if (cached) return cached
  const raw = process.env.TOKEN_ENCRYPTION_KEY
  if (!raw) throw new Error("TOKEN_ENCRYPTION_KEY is not set (see .env.example)")
  const master = Buffer.from(raw, "base64")
  if (master.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must be 32 bytes, base64-encoded")
  const key = Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), `studio:${purpose}:v1`, 32))
  keys.set(purpose, key)
  return key
}

export function isCryptoConfigured() {
  return !!process.env.TOKEN_ENCRYPTION_KEY
}

export function seal(purpose: Purpose, plaintext: string, context: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", keyFor(purpose), iv)
  cipher.setAAD(Buffer.from(context))
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  return ["v1", iv, cipher.getAuthTag(), ciphertext].map((part) => (typeof part === "string" ? part : part.toString("base64url"))).join(".")
}

/** Throws when the value was sealed for another purpose or context, or was altered. */
export function open(purpose: Purpose, sealed: string, context: string): string {
  const [version, iv, tag, ciphertext] = sealed.split(".")
  if (version !== "v1" || !iv || !tag || ciphertext === undefined) throw new Error("Not a sealed value")
  const decipher = createDecipheriv("aes-256-gcm", keyFor(purpose), Buffer.from(iv, "base64url"))
  decipher.setAAD(Buffer.from(context))
  decipher.setAuthTag(Buffer.from(tag, "base64url"))
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8")
}
