import "server-only"
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

/* The studio's bucket. Files never pass through the web server on their
   way in: the browser is handed a signed address and sends the file
   straight to S3, in one request or in parts. The bucket is private; a
   network that fetches media by URL is given a signed link that works for
   a couple of hours, and so is the page that shows a thumbnail.

   This is the studio's own bucket (AWS_BUCKET_NAME), never the main
   site's. AWS_BUCKET_OWNER, when set, makes every request fail unless the
   bucket belongs to that account. AWS_ENDPOINT_URL points at an
   S3-compatible stand-in (the tests' fake, MinIO). */

type Config = { client: S3Client; bucket: string; owner?: string }

let cached: Config | undefined

export function isStorageConfigured() {
  const env = process.env
  return !!(env.AWS_ACCESS_KEY && env.AWS_SECRET_KEY && env.AWS_REGION && env.AWS_BUCKET_NAME)
}

export class StorageNotConfigured extends Error {
  constructor() {
    super("Media storage is not set up on this deployment (the AWS_* variables in .env.example).")
    this.name = "StorageNotConfigured"
  }
}

function config(): Config {
  if (cached) return cached
  if (!isStorageConfigured()) throw new StorageNotConfigured()
  const endpoint = process.env.AWS_ENDPOINT_URL || undefined
  cached = {
    client: new S3Client({
      region: process.env.AWS_REGION,
      credentials: { accessKeyId: process.env.AWS_ACCESS_KEY!, secretAccessKey: process.env.AWS_SECRET_KEY! },
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      // A signed address must not demand a checksum the browser never sends.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    }),
    bucket: process.env.AWS_BUCKET_NAME!,
    owner: process.env.AWS_BUCKET_OWNER || undefined,
  }
  return cached
}

/** For tests that change the environment between cases. */
export function resetStorage() {
  cached = undefined
}

const target = (key: string) => {
  const { bucket, owner } = config()
  return { Bucket: bucket, Key: key, ...(owner ? { ExpectedBucketOwner: owner } : {}) }
}

/** An address the browser can PUT exactly this file to: the type and the
    size are part of the signature, so nothing else will be accepted. */
export function presignPut(key: string, mime: string, bytes: number, expiresIn = 15 * 60) {
  return getSignedUrl(config().client, new PutObjectCommand({ ...target(key), ContentType: mime, ContentLength: bytes }), {
    expiresIn,
    signableHeaders: new Set(["content-type", "content-length"]),
  })
}

/** Writes a file the server holds, such as a picture the studio drew, straight to the bucket. */
export async function put(key: string, bytes: Uint8Array, mime: string) {
  await config().client.send(new PutObjectCommand({ ...target(key), Body: bytes, ContentType: mime, ContentLength: bytes.byteLength }))
}

export async function createMultipart(key: string, mime: string) {
  const { UploadId } = await config().client.send(new CreateMultipartUploadCommand({ ...target(key), ContentType: mime }))
  if (!UploadId) throw new Error("S3 did not start the multipart upload")
  return UploadId
}

export function presignPart(key: string, uploadId: string, partNumber: number, expiresIn = 60 * 60) {
  return getSignedUrl(config().client, new UploadPartCommand({ ...target(key), UploadId: uploadId, PartNumber: partNumber }), {
    expiresIn,
  })
}

export async function completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]) {
  await config().client.send(
    new CompleteMultipartUploadCommand({
      ...target(key),
      UploadId: uploadId,
      MultipartUpload: {
        Parts: [...parts].sort((a, b) => a.partNumber - b.partNumber).map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })),
      },
    }),
  )
}

export async function abortMultipart(key: string, uploadId: string) {
  await config().client.send(new AbortMultipartUploadCommand({ ...target(key), UploadId: uploadId }))
}

/** What is really there, or null when nothing is. */
export async function head(key: string): Promise<{ bytes: number; mime: string | null } | null> {
  try {
    const found = await config().client.send(new HeadObjectCommand(target(key)))
    return { bytes: found.ContentLength ?? 0, mime: found.ContentType ?? null }
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
    if (status === 404) return null
    throw error
  }
}

/** Part of a file, both ends inclusive, or all of it. */
export async function read(key: string, range?: { start: number; end: number }): Promise<Uint8Array> {
  const found = await config().client.send(
    new GetObjectCommand({ ...target(key), ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}) }),
  )
  if (!found.Body) throw new Error("S3 returned no body")
  return found.Body.transformToByteArray()
}

export async function stream(key: string): Promise<ReadableStream<Uint8Array>> {
  const found = await config().client.send(new GetObjectCommand(target(key)))
  if (!found.Body) throw new Error("S3 returned no body")
  return found.Body.transformToWebStream() as ReadableStream<Uint8Array>
}

/** A link anyone holding it can GET the file from, until it expires. With `saveAs`, the browser saves the file under that name and does not open it. */
export function presignGet(key: string, expiresIn = 60 * 60, saveAs?: string) {
  // The plain name for browsers that read nothing else, and the real one beside it.
  const disposition = saveAs
    ? `attachment; filename="${saveAs.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(saveAs)}`
    : undefined
  return getSignedUrl(config().client, new GetObjectCommand({ ...target(key), ResponseContentDisposition: disposition }), { expiresIn })
}

export async function remove(key: string) {
  await config().client.send(new DeleteObjectCommand(target(key)))
}
