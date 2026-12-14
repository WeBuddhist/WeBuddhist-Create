import "server-only"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import * as schema from "./schema"

/* One pool per process, kept on globalThis so `next dev`'s module reloads
   do not open a new one each time. Render's Postgres needs TLS from outside
   its network and presents a certificate the Node trust store does not
   know, hence rejectUnauthorized: false. A local Postgres needs none; set
   DATABASE_SSL=false for any other host that does not speak TLS.

   This is the studio's own database. It must never be pointed at the main
   site's. */

function createPool() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set (see .env.example)")
  }
  const ssl =
    process.env.DATABASE_SSL === "false" || /localhost|127\.0\.0\.1/.test(connectionString) ? undefined : { rejectUnauthorized: false }
  const pool = new Pool({ connectionString, ssl, max: 5 })
  // A connection that drops while idle (the network went away, the laptop
  // slept) is reported here. The pool has already discarded it and opens a
  // fresh one on the next query; without a listener Node treats the report
  // as an uncaught exception.
  pool.on("error", (error) => {
    console.warn(`[db] dropped an idle connection: ${error.message}`)
  })
  return pool
}

const globalForDb = globalThis as unknown as { __studioPool?: Pool }

function getPool() {
  globalForDb.__studioPool ??= createPool()
  return globalForDb.__studioPool
}

function create() {
  return drizzle({ client: getPool(), schema })
}

export type Db = ReturnType<typeof create>
/** The client inside db().transaction(...). */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0]
/** Either: what a function takes when it can run inside or outside a transaction. */
export type Executor = Db | Tx

let instance: Db | undefined

/** The Drizzle client. Built on first use, so importing this module never
    needs the database variable to be set (a build has none). */
export function db() {
  instance ??= create()
  return instance
}

export { schema }
