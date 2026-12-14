// Deletes everything the studio holds about one person, for a deletion
// request sent to the address on /data-deletion. That page promises it is
// done within seven days.
//
//   npm run user:delete -- someone@example.com             shows what would go
//   npm run user:delete -- someone@example.com --confirm   deletes it
//
// It acts on whatever DATABASE_URL and the AWS_* variables point at. On a
// laptop that is production (.env.local), so read the first form's answer
// before running the second.
//
// What goes: the person's uploaded files (from the bucket), their posts and
// the history of each, their connected accounts with the sealed sign-ins,
// their scripts (shared ones leave the directory), and their row in
// `users`. What stays: posts already published on the networks, copies
// other creators made of a script they shared, and their WeBuddhist
// sign-in in Firebase, which the apps share.
//
// The files go first. If the bucket cannot be reached nothing is deleted
// from the database, so no file is left behind without a row to find it by;
// run it again. Deleting a file that is already gone is not an error.
import { AbortMultipartUploadCommand, DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { Pool } from "pg"

const args = process.argv.slice(2)
const confirm = args.includes("--confirm")
const email = args
  .find((arg) => !arg.startsWith("--"))
  ?.trim()
  .toLowerCase()
if (!email || !email.includes("@")) {
  console.error("Usage: npm run user:delete -- <email> [--confirm]")
  process.exit(1)
}

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  console.error("DATABASE_URL is not set")
  process.exit(1)
}
// The same TLS rule as scripts/migrate.mjs and lib/db/index.ts.
const ssl =
  process.env.DATABASE_SSL === "false" || /localhost|127\.0\.0\.1/.test(connectionString) ? undefined : { rejectUnauthorized: false }
const where = new URL(connectionString)

const megabytes = (bytes) => `${(Number(bytes) / 1_000_000).toFixed(1)} MB`

const pool = new Pool({ connectionString, ssl, max: 1 })
try {
  const { rows: found } = await pool.query("select id, email, name, created_at from users where email = $1", [email])
  if (found.length === 0) {
    console.error(`Nobody with the address ${email} has used the studio (database ${where.pathname.slice(1)} on ${where.hostname}).`)
    process.exitCode = 1
  } else {
    const user = found[0]
    const one = async (sql) => (await pool.query(sql, [user.id])).rows[0]
    const accounts = await one("select count(*)::int as n from social_accounts where user_id = $1")
    const posts = await one("select count(*)::int as n from posts where user_id = $1")
    const moving = await one(
      "select count(*)::int as n from post_targets t join posts p on p.id = t.post_id where p.user_id = $1 and t.status in ('queued', 'publishing', 'processing')",
    )
    // A database the scripts migration has not reached yet has no scripts to count, and a request must still be carried out.
    const scripts = (await pool.query("select to_regclass('scripts') as found")).rows[0].found
      ? await one("select count(*)::int as n, count(*) filter (where visibility = 'public')::int as shared from scripts where user_id = $1")
      : { n: 0, shared: 0 }
    const { rows: files } = await pool.query("select storage_key, upload_id, bytes from media_assets where user_id = $1", [user.id])
    const total = files.reduce((sum, file) => sum + Number(file.bytes), 0)

    console.log(`${user.email}${user.name ? ` (${user.name})` : ""}, in the studio since ${user.created_at.toISOString().slice(0, 10)}`)
    console.log(
      `Database ${where.pathname.slice(1)} on ${where.hostname}${process.env.AWS_BUCKET_NAME ? `, bucket ${process.env.AWS_BUCKET_NAME}` : ""}`,
    )
    console.log(`  connected accounts: ${accounts.n}`)
    console.log(`  posts:              ${posts.n}`)
    console.log(`  scripts:            ${scripts.n}${scripts.shared ? ` (${scripts.shared} shared in the directory)` : ""}`)
    console.log(`  files:              ${files.length} (${megabytes(total)})`)

    if (moving.n > 0) {
      console.error(`\n${moving.n} of their posts are being sent right now. Nothing was deleted; try again in a few minutes.`)
      process.exitCode = 1
    } else if (!confirm) {
      console.log("\nNothing was deleted. Run it again with --confirm to delete all of this.")
    } else {
      await removeFiles(files)
      const client = await pool.connect()
      try {
        await client.query("begin")
        // Posts first: their files and accounts cannot go while a post points at them.
        await client.query("delete from posts where user_id = $1", [user.id])
        // Their scripts go with the row (scripts.user_id cascades).
        await client.query("delete from users where id = $1", [user.id])
        await client.query("commit")
      } catch (error) {
        await client.query("rollback")
        throw error
      } finally {
        client.release()
      }
      console.log("\nDeleted. Write back to say it is done, and that:")
      console.log("  - posts already published stay on the networks until they delete them there;")
      if (scripts.shared > 0)
        console.log("  - scripts they shared are out of the directory; copies other creators already made stay with those creators;")
      console.log("  - they can remove the studio from their Google account at security.google.com/settings/security/permissions;")
      console.log("  - their WeBuddhist sign-in is untouched. If they sign in to the studio again, they start empty.")
    }
  }
} catch (error) {
  console.error("\nStopped:", error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}

async function removeFiles(files) {
  if (files.length === 0) return
  const env = process.env
  if (!(env.AWS_ACCESS_KEY && env.AWS_SECRET_KEY && env.AWS_REGION && env.AWS_BUCKET_NAME)) {
    throw new Error("they have files in the bucket and the AWS_* variables are not set. Nothing was deleted.")
  }
  // The same client settings as lib/storage.ts.
  const endpoint = env.AWS_ENDPOINT_URL || undefined
  const s3 = new S3Client({
    region: env.AWS_REGION,
    credentials: { accessKeyId: env.AWS_ACCESS_KEY, secretAccessKey: env.AWS_SECRET_KEY },
    ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
  })
  const target = (key) => ({
    Bucket: env.AWS_BUCKET_NAME,
    Key: key,
    ...(env.AWS_BUCKET_OWNER ? { ExpectedBucketOwner: env.AWS_BUCKET_OWNER } : {}),
  })
  try {
    for (const file of files) {
      // An upload that never finished: its parts are not an object yet.
      if (file.upload_id)
        await s3.send(new AbortMultipartUploadCommand({ ...target(file.storage_key), UploadId: file.upload_id })).catch(() => {})
      await s3.send(new DeleteObjectCommand(target(file.storage_key)))
    }
  } catch (error) {
    throw new Error(`a file could not be removed from the bucket (${error.message}). Nothing was deleted from the database; run it again.`)
  } finally {
    s3.destroy()
  }
}
