import "server-only"
import { and, arrayContains, count, desc, eq, gt, isNull, or, sql } from "drizzle-orm"

import type { Db } from "@/lib/db"
import { scripts, users, type ScriptRow, type ScriptStatus } from "@/lib/db/schema"
import {
  isDuration,
  MAX_BODY_LENGTH,
  MAX_PROMPT_LENGTH,
  MAX_RUNS_PER_DAY,
  MAX_TITLE_LENGTH,
  RUN_TIMEOUT_MS,
  tidyTags,
  withoutCues,
  withoutMarkers,
  type ScriptSource,
} from "@/lib/script/rules"

/* A creator's scripts, and the directory of the ones they have shared.
   Every read and write of the `scripts` table is here.

   A script belongs to one creator. Each function takes the signed-in
   user's id and changes only that user's rows. Anyone signed in can read a
   shared script and start their own from it; nobody but its owner can
   change it, and its prompt stays its owner's.

   A script's status moves once: generating → ready, or generating →
   failed. Both moves are a compare-and-set on `generating`, so a run that
   finishes after its script was deleted, or twice, changes nothing. */

/** A refusal the creator should read, as opposed to a bug. */
export class ScriptError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ScriptError"
  }
}

export type ScriptView = {
  id: string
  title: string
  body: string
  language: string | null
  durationSeconds: number
  status: ScriptStatus
  /** Why the run failed. */
  errorMessage: string | null
  /** Every passage the run cited. The body says which are still cited (citedKeys). */
  sources: ScriptSource[]
  tags: string[]
  shared: boolean
  authorName: string
  /** Whether it is the asking user's own. */
  mine: boolean
  /** What its owner asked for. Null for anyone else. */
  prompt: string | null
  createdAt: string
  updatedAt: string
}

/** A script as a row of a list. */
export type ScriptCard = {
  id: string
  title: string
  /** How it begins, as plain text. */
  excerpt: string
  tags: string[]
  language: string | null
  durationSeconds: number
  status: ScriptStatus
  shared: boolean
  authorName: string
  /** ISO time: when it was shared, in the directory; when it was made, among one's own. */
  at: string
}

const INTERRUPTED = "The run was interrupted before it finished. Nothing was lost but the wait: try again."
const ANONYMOUS = "A creator"

/** A run that never reported back reads as failed (RUN_TIMEOUT_MS). */
function statusOf(row: Pick<ScriptRow, "status" | "createdAt">, now: Date): ScriptStatus {
  return row.status === "generating" && now.getTime() - row.createdAt.getTime() > RUN_TIMEOUT_MS ? "failed" : row.status
}

const plain = (body: string) =>
  withoutMarkers(withoutCues(body))
    .replace(/^#+\s*/gm, "")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim()

/* ---------- a run ---------- */

export type RunInput = { prompt: string; durationSeconds: number }

/** Opens a run: the script's row, `generating`. One at a time for a
    creator, and no more than MAX_RUNS_PER_DAY in any 24 hours; a script
    deleted since still took its run, but its row is gone, so it is not
    counted. */
export async function startScript(db: Db, userId: string, input: RunInput, now = new Date()): Promise<string> {
  const prompt = input.prompt.trim()
  if (!prompt) throw new ScriptError("Say what the script should be about.")
  if (prompt.length > MAX_PROMPT_LENGTH) {
    throw new ScriptError(`Keep the request under ${MAX_PROMPT_LENGTH.toLocaleString("en")} characters.`)
  }
  if (!isDuration(input.durationSeconds)) throw new ScriptError("Choose one of the lengths on the slider.")

  return db.transaction(async (tx) => {
    // Two requests from the same creator take turns here, so both cannot slip under the limits.
    await tx.execute(sql`select 1 from ${users} where ${users.id} = ${userId} for update`)

    const [running] = await tx
      .select({ id: scripts.id })
      .from(scripts)
      .where(
        and(eq(scripts.userId, userId), eq(scripts.status, "generating"), gt(scripts.createdAt, new Date(now.getTime() - RUN_TIMEOUT_MS))),
      )
      .limit(1)
    if (running) throw new ScriptError("A script of yours is still being written. Wait for it to finish, then start the next.")

    const [{ runs }] = await tx
      .select({ runs: count() })
      .from(scripts)
      .where(
        and(eq(scripts.userId, userId), isNull(scripts.copiedFromId), gt(scripts.createdAt, new Date(now.getTime() - 24 * 60 * 60_000))),
      )
    if (runs >= MAX_RUNS_PER_DAY) {
      throw new ScriptError(`You have reached ${MAX_RUNS_PER_DAY} scripts in 24 hours. Try again tomorrow.`)
    }

    const [row] = await tx
      .insert(scripts)
      .values({ userId, prompt, durationSeconds: input.durationSeconds, createdAt: now, updatedAt: now })
      .returning({ id: scripts.id })
    return row.id
  })
}

export type RunResult = {
  title: string
  body: string
  language: string | null
  sources: ScriptSource[]
  tags: string[]
  model: string
  usage: Record<string, number>
}

/** Closes a run with what it wrote. False when the script is no longer waiting for one. */
export async function finishScript(db: Db, id: string, result: RunResult, now = new Date()): Promise<boolean> {
  const updated = await db
    .update(scripts)
    .set({
      title: result.title.trim().slice(0, MAX_TITLE_LENGTH) || "Untitled script",
      body: result.body.slice(0, MAX_BODY_LENGTH),
      language: result.language,
      sources: result.sources,
      tags: tidyTags(result.tags),
      model: result.model,
      usage: result.usage,
      status: "ready",
      errorMessage: null,
      updatedAt: now,
    })
    .where(and(eq(scripts.id, id), eq(scripts.status, "generating")))
    .returning({ id: scripts.id })
  return updated.length > 0
}

/** Closes a run that did not produce a script, with the reason for the creator. */
export async function failScript(db: Db, id: string, message: string, now = new Date()): Promise<boolean> {
  const updated = await db
    .update(scripts)
    .set({ status: "failed", errorMessage: message, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.status, "generating")))
    .returning({ id: scripts.id })
  return updated.length > 0
}

/* ---------- reading ---------- */

/** One script: the user's own, or one that is shared. Someone else's private script and no script look the same. */
export async function getScript(db: Db, userId: string, id: string, now = new Date()): Promise<ScriptView | null> {
  const [found] = await db
    .select({ row: scripts, authorName: users.name })
    .from(scripts)
    .innerJoin(users, eq(users.id, scripts.userId))
    .where(and(eq(scripts.id, id), or(eq(scripts.userId, userId), eq(scripts.visibility, "public"))))
    .limit(1)
  if (!found) return null
  const { row } = found
  const mine = row.userId === userId
  const status = statusOf(row, now)
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    language: row.language,
    durationSeconds: row.durationSeconds,
    status,
    errorMessage: status === "failed" && mine ? (row.errorMessage ?? INTERRUPTED) : null,
    sources: row.sources,
    tags: row.tags,
    shared: row.visibility === "public",
    authorName: found.authorName?.trim() || ANONYMOUS,
    mine,
    prompt: mine ? row.prompt : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

const card = {
  id: scripts.id,
  title: scripts.title,
  // Enough of the start to make an excerpt from, without carrying every script whole.
  start: sql<string>`left(${scripts.body}, 600)`,
  tags: scripts.tags,
  language: scripts.language,
  durationSeconds: scripts.durationSeconds,
  status: scripts.status,
  visibility: scripts.visibility,
  createdAt: scripts.createdAt,
  sharedAt: scripts.sharedAt,
  prompt: scripts.prompt,
  authorName: users.name,
}

type CardRow = {
  id: string
  title: string
  start: string
  tags: string[]
  language: string | null
  durationSeconds: number
  status: ScriptStatus
  visibility: ScriptRow["visibility"]
  createdAt: Date
  sharedAt: Date | null
  prompt: string
  authorName: string | null
}

const EXCERPT_LENGTH = 220

function toCard(row: CardRow, now: Date, own: boolean): ScriptCard {
  const text = plain(row.start)
  return {
    id: row.id,
    // One's own unfinished script has no title yet: it goes by what was asked for.
    title: row.title || (own ? row.prompt : "Untitled script"),
    excerpt: text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…` : text,
    tags: row.tags,
    language: row.language,
    durationSeconds: row.durationSeconds,
    status: statusOf(row, now),
    shared: row.visibility === "public",
    authorName: row.authorName?.trim() || ANONYMOUS,
    at: (own ? row.createdAt : (row.sharedAt ?? row.createdAt)).toISOString(),
  }
}

/** The user's own scripts, the newest first. */
export async function listScripts(db: Db, userId: string, limit = 100, now = new Date()): Promise<ScriptCard[]> {
  const rows = await db
    .select(card)
    .from(scripts)
    .innerJoin(users, eq(users.id, scripts.userId))
    .where(eq(scripts.userId, userId))
    .orderBy(desc(scripts.createdAt))
    .limit(limit)
  return rows.map((row) => toCard(row, now, true))
}

/* ---------- the directory ---------- */

/** Shared scripts, the latest shared first; with `tag`, only those that carry it. */
export async function listDirectory(db: Db, options: { tag?: string; limit?: number } = {}, now = new Date()): Promise<ScriptCard[]> {
  const [tag] = options.tag ? tidyTags([options.tag]) : []
  if (options.tag && !tag) return []
  const rows = await db
    .select(card)
    .from(scripts)
    .innerJoin(users, eq(users.id, scripts.userId))
    .where(and(eq(scripts.visibility, "public"), tag ? arrayContains(scripts.tags, [tag]) : undefined))
    .orderBy(desc(scripts.sharedAt))
    .limit(options.limit ?? 60)
  return rows.map((row) => toCard(row, now, false))
}

/** The tags shared scripts carry, the most used first. */
export async function listDirectoryTags(db: Db, limit = 40): Promise<{ tag: string; count: number }[]> {
  const tag = sql<string>`tag`
  return db
    .select({ tag, count: count() })
    .from(sql`${scripts}, unnest(${scripts.tags}) as tag`)
    .where(eq(scripts.visibility, "public"))
    .groupBy(tag)
    .orderBy(desc(count()), tag)
    .limit(limit)
}

/* ---------- changing one's own ---------- */

async function own(db: Db, userId: string, id: string): Promise<ScriptRow> {
  const [row] = await db
    .select()
    .from(scripts)
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId)))
    .limit(1)
  if (!row) throw new ScriptError("That script is not here any more.")
  return row
}

/** Saves the creator's own edits to a finished script. */
export async function saveScript(db: Db, userId: string, id: string, input: { title: string; body: string }, now = new Date()) {
  const title = input.title.trim()
  if (!title) throw new ScriptError("Give the script a title.")
  if (title.length > MAX_TITLE_LENGTH) throw new ScriptError(`Keep the title under ${MAX_TITLE_LENGTH} characters.`)
  if (!input.body.trim()) throw new ScriptError("The script is empty. Delete it if you no longer want it.")
  if (input.body.length > MAX_BODY_LENGTH) throw new ScriptError("The script is too long to save.")

  const updated = await db
    .update(scripts)
    .set({ title, body: input.body, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId), eq(scripts.status, "ready")))
    .returning({ id: scripts.id })
  if (updated.length === 0) throw new ScriptError("That script cannot be edited: it is not here any more, or it was never finished.")
}

/** Deletes the creator's own script. Scripts others started from it stay. */
export async function deleteScript(db: Db, userId: string, id: string) {
  await db.delete(scripts).where(and(eq(scripts.id, id), eq(scripts.userId, userId)))
}

/** Puts a finished script in the directory under `tags`, or changes the tags of one already there. */
export async function shareScript(db: Db, userId: string, id: string, tags: string[], now = new Date()) {
  const row = await own(db, userId, id)
  if (statusOf(row, now) !== "ready") throw new ScriptError("Only a finished script can be shared.")
  const tidy = tidyTags(tags)
  if (tidy.length === 0) throw new ScriptError("Add at least one tag, so the script can be found.")

  await db
    .update(scripts)
    // The time of the first sharing stands: changing tags does not move a script to the top.
    .set({ visibility: "public", sharedAt: row.sharedAt ?? now, tags: tidy, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId), eq(scripts.status, "ready")))
}

/** Takes a script out of the directory. It keeps its tags, for the next time. */
export async function unshareScript(db: Db, userId: string, id: string, now = new Date()) {
  await db
    .update(scripts)
    .set({ visibility: "private", sharedAt: null, updatedAt: now })
    .where(and(eq(scripts.id, id), eq(scripts.userId, userId)))
}

/** A private copy of a shared script (or of one's own) to work on. The
    text, its sources and its tags come along; the request that made it
    does not, when it was someone else's. */
export async function copyScript(db: Db, userId: string, id: string, now = new Date()): Promise<string> {
  const [source] = await db
    .select()
    .from(scripts)
    .where(and(eq(scripts.id, id), eq(scripts.status, "ready"), or(eq(scripts.userId, userId), eq(scripts.visibility, "public"))))
    .limit(1)
  if (!source) throw new ScriptError("That script is no longer shared.")

  const [row] = await db
    .insert(scripts)
    .values({
      userId,
      title: source.title,
      prompt: source.userId === userId ? source.prompt : "",
      body: source.body,
      language: source.language,
      durationSeconds: source.durationSeconds,
      status: "ready",
      sources: source.sources,
      tags: source.tags,
      copiedFromId: source.id,
      model: source.model,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: scripts.id })
  return row.id
}
