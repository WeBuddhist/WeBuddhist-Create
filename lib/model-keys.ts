import "server-only"
import { and, eq, like } from "drizzle-orm"

import { open, seal } from "@/lib/crypto"
import type { Db } from "@/lib/db"
import { modelKeys, users } from "@/lib/db/schema"
import { modelWithKey, scriptModel, type ScriptModel } from "@/lib/script/model"
import { defaultModel, keyHint, ownChoice, ownModel, parseChoice, PROVIDERS, type ModelChoice, type Provider } from "@/lib/script/providers"
import { ScriptError } from "@/lib/scripts"

/* The keys creators bring for AI services, and which model each creator
   has chosen to write with. Every read and write of `model_keys` and of
   `users.script_model` is here.

   A key is sealed with the creator and the service it is for as its
   context, so one moved to another row cannot be opened. It is opened in
   one place, modelForChoice, to hand to the model that writes; the page
   only ever sees its last few characters. */

/** What the page is told of a saved key. */
export type ModelKeyInfo = { provider: Provider; hint: string }

const context = (userId: string, provider: Provider) => `model-key:${userId}:${provider}`

export async function listModelKeys(db: Db, userId: string): Promise<ModelKeyInfo[]> {
  const rows = await db
    .select({ provider: modelKeys.provider, hint: modelKeys.hint })
    .from(modelKeys)
    .where(eq(modelKeys.userId, userId))
    .orderBy(modelKeys.createdAt)
  return rows.filter((row) => row.provider in PROVIDERS)
}

/** Keeps `key` for `provider`, in place of any the creator had, and makes that service's first model theirs. Returns the hint shown for it. */
export async function saveModelKey(db: Db, userId: string, provider: Provider, key: string, now = new Date()): Promise<string> {
  const hint = keyHint(key)
  const keyEnc = seal("model-keys", key, context(userId, provider))
  await db.transaction(async (tx) => {
    await tx
      .insert(modelKeys)
      .values({ userId, provider, keyEnc, hint, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: [modelKeys.userId, modelKeys.provider], set: { keyEnc, hint, updatedAt: now } })
    await tx
      .update(users)
      .set({ scriptModel: ownChoice(provider, defaultModel(provider).id), updatedAt: now })
      .where(eq(users.id, userId))
  })
  return hint
}

/** Forgets the creator's key for `provider`. A creator writing with it goes back to the studio's model. */
export async function removeModelKey(db: Db, userId: string, provider: Provider, now = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(modelKeys).where(and(eq(modelKeys.userId, userId), eq(modelKeys.provider, provider)))
    await tx
      .update(users)
      .set({ scriptModel: null, updatedAt: now })
      .where(and(eq(users.id, userId), like(users.scriptModel, `own:${provider}:%`)))
  })
}

/** Remembers which model the creator writes with. A service they have no key for is not remembered. */
export async function chooseModel(db: Db, userId: string, choice: ModelChoice, now = new Date()): Promise<void> {
  const own = ownModel(choice)
  if (own && !(await hasKey(db, userId, own.provider))) throw new ScriptError(`Add a key from ${PROVIDERS[own.provider].name} first.`)
  await db
    .update(users)
    .set({ scriptModel: own ? choice : null, updatedAt: now })
    .where(eq(users.id, userId))
}

/** The model the creator last chose, as far as they still can: a choice whose key is gone, or whose model is no longer offered, is the studio's model. */
export async function chosenModel(db: Db, userId: string): Promise<ModelChoice> {
  const [row] = await db.select({ scriptModel: users.scriptModel }).from(users).where(eq(users.id, userId)).limit(1)
  const choice = parseChoice(row?.scriptModel)
  const own = choice && ownModel(choice)
  return choice && own && (await hasKey(db, userId, own.provider)) ? choice : "studio"
}

async function hasKey(db: Db, userId: string, provider: Provider): Promise<boolean> {
  const [row] = await db
    .select({ id: modelKeys.id })
    .from(modelKeys)
    .where(and(eq(modelKeys.userId, userId), eq(modelKeys.provider, provider)))
    .limit(1)
  return !!row
}

/** The model a run is written with: the studio's, or the creator's own key for a service. Throws ScriptError when they have no key for it, and ModelNotConfigured when the studio has none. */
export async function modelForChoice(db: Db, userId: string, choice: ModelChoice): Promise<ScriptModel> {
  const own = ownModel(choice)
  if (!own) return scriptModel()
  const { provider, model } = own
  const [row] = await db
    .select({ keyEnc: modelKeys.keyEnc })
    .from(modelKeys)
    .where(and(eq(modelKeys.userId, userId), eq(modelKeys.provider, provider)))
    .limit(1)
  if (!row)
    throw new ScriptError(`You have no key from ${PROVIDERS[provider].name} saved. Add one from the model menu, or choose another model.`)
  return modelWithKey(provider, model.id, open("model-keys", row.keyEnc, context(userId, provider)))
}
