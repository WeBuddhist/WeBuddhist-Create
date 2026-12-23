import { relations, sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core"

import type { Word } from "../clipper/rules"
import type { Brief, ScriptSource } from "../script/rules"
import type { Book } from "../storybook/rules"

/* The studio's own database. It follows the main site's conventions (uuid
   keys, timestamptz, `<table>_<columns>_idx`) but shares no tables with it:
   the two know the same person by their sign-in, never by a shared row. */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}

/* Everyone who has opened the studio. Everything a creator owns here
   (connected accounts, media, posts) hangs off this row and not off the
   sign-in's own id, which has changed once already (Auth0, then Firebase)
   and which one person can have two of. lib/users.ts keeps them on one row
   by email. */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Firebase Authentication's id for the account. Null only on a row
        made in the Auth0 days whose owner has not signed in since. */
    firebaseUid: text("firebase_uid"),
    /** The id Auth0 gave, kept for rows made before the move to Firebase.
        Nothing reads it; new rows have none. */
    auth0Sub: text("auth0_sub"),
    /** Lower-cased. Only verified emails get this far (lib/session.ts). */
    email: text("email").notNull(),
    name: text("name"),
    picture: text("picture"),
    /** IANA zone, e.g. "Asia/Kolkata". Null until the browser has told us;
        schedules are shown and entered in it. */
    timezone: text("timezone"),
    /** What the creator has left to spend on what the studio's AI makes
        for them (lib/credits.ts). The default is STARTING_CREDITS
        (lib/credits/rules.ts): a new row starts with it. */
    credits: integer("credits").default(100).notNull(),
    /** No limit: nothing this creator makes is taken from `credits`. Set
        by an admin, for someone who should never run out. */
    creditsUnlimited: boolean("credits_unlimited").default(false).notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("users_firebase_uid_idx").on(table.firebaseUid),
    uniqueIndex("users_auth0_sub_idx").on(table.auth0Sub),
    uniqueIndex("users_email_idx").on(table.email),
  ],
)

/* A social account a creator has connected. `active` can be posted to;
   `needs_reauth` has a token the network no longer accepts and waits for
   the creator to connect it again; `disconnected` was removed by the
   creator: its tokens are wiped and the row stays, because old posts
   point at it. A YouTube channel's row is left nameless as well: what
   YouTube said about it goes too (forgetAccount). A YouTube channel is
   also disconnected by the studio itself, once Google no longer accepts
   its sign-in (lib/publish/recheck.ts). */
export const socialAccountStatus = pgEnum("social_account_status", ["active", "needs_reauth", "disconnected"])

export const socialAccounts = pgTable(
  "social_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** A network id from lib/publish/registry.ts. Text, not an enum, so a
        new network is a new adapter and no migration. */
    network: text("network").notNull(),
    /** The network's own id for the account (channel id, page id, DID). */
    externalId: text("external_id").notNull(),
    handle: text("handle"),
    displayName: text("display_name").notNull(),
    avatarUrl: text("avatar_url"),
    profileUrl: text("profile_url"),
    /** Sealed by lib/crypto.ts; never plain text. */
    accessTokenEnc: text("access_token_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scopes: text("scopes").array(),
    /** Whatever else the adapter needs to post (a page id, a PDS host). */
    meta: jsonb("meta").$type<Record<string, unknown>>().default({}).notNull(),
    status: socialAccountStatus("status").default("active").notNull(),
    statusReason: text("status_reason"),
    lastRefreshedAt: timestamp("last_refreshed_at", { withTimezone: true }),
    /** When the network last confirmed the studio's access and what this
        row says of the account was read from it again. Set on connecting,
        and kept moving only for a network that must be asked again on a
        schedule (YouTube; lib/publish/recheck.ts). A row older than this
        column counts from the day the column was added. */
    checkedAt: timestamp("checked_at", { withTimezone: true }).defaultNow().notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("social_accounts_user_id_network_external_id_idx").on(table.userId, table.network, table.externalId),
    index("social_accounts_user_id_status_idx").on(table.userId, table.status),
    check(
      "social_accounts_disconnected_has_no_tokens",
      sql`${table.status} <> 'disconnected' or (${table.accessTokenEnc} is null and ${table.refreshTokenEnc} is null)`,
    ),
  ],
)

/* A file a creator has put in the studio, uploaded from their computer
   (`source` says where it came from). It lives in the
   studio's bucket under `storage_key`; the row is what posts point at.
   uploading → ready | failed. Only the size, the type and (for images) the
   dimensions are checked by the server; a video's dimensions and length
   are what the browser reported, good for advice and nothing more. */
export const mediaKind = pgEnum("media_kind", ["image", "video", "audio"])
export const mediaStatus = pgEnum("media_status", ["uploading", "ready", "failed"])

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: mediaKind("kind").notNull(),
    /** "upload" or "generated". */
    source: text("source").default("upload").notNull(),
    /** Which room it takes up: "posts", the room every creator has for
        what they post and make, or "sources", the larger room for the
        long videos the Clipper cuts from (lib/clipper/rules.ts). */
    allowance: text("allowance").default("posts").notNull(),
    status: mediaStatus("status").default("uploading").notNull(),
    storageKey: text("storage_key").notNull(),
    /** The multipart upload in progress, for a large file. */
    uploadId: text("upload_id"),
    mime: text("mime").notNull(),
    bytes: bigint("bytes", { mode: "number" }).notNull(),
    originalFilename: text("original_filename").notNull(),
    width: integer("width"),
    height: integer("height"),
    durationMs: integer("duration_ms"),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("media_assets_storage_key_idx").on(table.storageKey),
    index("media_assets_user_id_created_at_idx").on(table.userId, table.createdAt),
    index("media_assets_uploading_created_at_idx")
      .on(table.createdAt)
      .where(sql`${table.status} = 'uploading'`),
  ],
)

/* draft → scheduled → publishing → published | partial | failed, or
   draft → publishing when published at once. `partial`: some networks
   took it and some did not. The last three are derived from the post's
   targets (settlePost in lib/publish/worker.ts) and can move among
   themselves when a target is retried. */
export const postStatus = pgEnum("post_status", ["draft", "scheduled", "publishing", "published", "partial", "failed"])

export const posts = pgTable(
  "posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The text every network gets unless its target overrides it. */
    body: text("body").default("").notNull(),
    status: postStatus("status").default("draft").notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    /** The zone the schedule was entered in, for showing it back. */
    timezone: text("timezone"),
    /** When the last target finished, for a post that reached any network. */
    publishedAt: timestamp("published_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("posts_user_id_status_updated_at_idx").on(table.userId, table.status, table.updatedAt),
    index("posts_user_id_scheduled_at_idx").on(table.userId, table.scheduledAt),
    index("posts_scheduled_at_idx")
      .on(table.scheduledAt)
      .where(sql`${table.status} = 'scheduled'`),
    check("posts_scheduled_has_time", sql`${table.status} <> 'scheduled' or ${table.scheduledAt} is not null`),
  ],
)

/* The files on a post, in the order the creator arranged them. */
export const postMedia = pgTable(
  "post_media",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    mediaAssetId: uuid("media_asset_id")
      .notNull()
      .references(() => mediaAssets.id),
    position: integer("position").notNull(),
    /** A description for people who cannot see the image. */
    altText: text("alt_text"),
  },
  (table) => [primaryKey({ columns: [table.postId, table.mediaAssetId] }), index("post_media_media_asset_id_idx").on(table.mediaAssetId)],
)

/* One post going to one account.
   pending:    chosen, the post has not started publishing.
   queued:     waiting for the worker, due at run_at.
   publishing: a worker holds it until locked_until.
   processing: the network has the post and is still working on it (video);
               the worker asks again at run_at using remote_handle.
   published | failed: done.
   uncertain:  an attempt ended and nobody knows whether the post went out
               (a crash, a timeout mid-request). Never retried on its own,
               so nothing is posted twice: the creator settles it. */
export const postTargetStatus = pgEnum("post_target_status", [
  "pending",
  "queued",
  "publishing",
  "processing",
  "published",
  "failed",
  "uncertain",
])

export const postTargets = pgTable(
  "post_targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    socialAccountId: uuid("social_account_id")
      .notNull()
      .references(() => socialAccounts.id),
    /** Copied from the account, so the worker need not join to pick an adapter. */
    network: text("network").notNull(),
    /** This network's own text, when it differs from the post's. */
    bodyOverride: text("body_override"),
    /** Per-network settings (a YouTube title, a privacy level). */
    options: jsonb("options").$type<Record<string, unknown>>().default({}).notNull(),
    status: postTargetStatus("status").default("pending").notNull(),
    /** When the worker should next pick it up (queued, processing). */
    runAt: timestamp("run_at", { withTimezone: true }),
    /** The lease of the worker that holds it (publishing). */
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    /** Publish attempts started. Status checks do not count. */
    attemptCount: integer("attempt_count").default(0).notNull(),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    /** What the adapter needs to ask the network how it is going. Saved
        after every remote step, so a restart resumes and does not repeat. */
    remoteHandle: jsonb("remote_handle").$type<unknown>(),
    externalPostId: text("external_post_id"),
    externalUrl: text("external_url"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("post_targets_post_id_social_account_id_idx").on(table.postId, table.socialAccountId),
    index("post_targets_social_account_id_idx").on(table.socialAccountId),
    index("post_targets_run_at_idx")
      .on(table.runAt)
      .where(sql`${table.status} in ('queued', 'processing')`),
    index("post_targets_locked_until_idx")
      .on(table.lockedUntil)
      .where(sql`${table.status} = 'publishing'`),
  ],
)

/* Every change of a target's status, with what the network said. The
   history a creator reads when a post did not go out. */
export const postTargetEvents = pgTable(
  "post_target_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postTargetId: uuid("post_target_id")
      .notNull()
      .references(() => postTargets.id, { onDelete: "cascade" }),
    fromStatus: postTargetStatus("from_status"),
    toStatus: postTargetStatus("to_status").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("post_target_events_post_target_id_created_at_idx").on(table.postTargetId, table.createdAt)],
)

/* A script the Script tool wrote for a creator (lib/scripts.ts). A row
   begins as a story being planned: `generating` while the brief is
   written, `briefed` once it is, `generating` again while the script is
   written from it, then `ready` or `failed`. A revised script is a new
   row that names the one it revised.
   generating → ready | failed. The row is made when the run starts, so a
   run that is cut off leaves a trace: one still `generating` long after it
   began is read as failed (RUN_TIMEOUT_MS in lib/script/rules.ts).

   `private` is seen by its owner alone. `public` is in the directory that
   every signed-in creator can browse by tag, and only a finished script
   can be there. */
export const scriptStatus = pgEnum("script_status", ["generating", "briefed", "ready", "failed"])
export const scriptVisibility = pgEnum("script_visibility", ["private", "public"])

export const scripts = pgTable(
  "scripts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").default("").notNull(),
    /** What the creator asked for, as they typed it. Theirs alone: a shared script does not show it. */
    prompt: text("prompt").notNull(),
    /** The script, in Markdown. A passage it draws on is cited as [[p1]], by its key in `sources`. */
    body: text("body").default("").notNull(),
    /** The story's plan, as the story agent wrote it and the creator edited it. Null until it is written. */
    brief: jsonb("brief").$type<Brief>(),
    /** The language it is written in, as a code ("en", "bo", "hi"). Null until the run has finished. */
    language: text("language"),
    /** The look of the story's pictures, as the cast agent proposed it and the creator edited it. Null until proposed. */
    style: text("style"),
    /** The colours the pictures keep to. */
    palette: text("palette"),
    /** When the creator approved the look. The style is fixed from then, and the cast can be drawn. */
    lookApprovedAt: timestamp("look_approved_at", { withTimezone: true }),
    /** The shape of the story's pictures: "16:9", "9:16" or "1:1" (lib/script/rules.ts, Format). */
    format: text("format").default("16:9").notNull(),
    /** The voice the story is read in (lib/script/rules.ts, VOICES). Null means the default. */
    voice: text("voice"),
    /** How long the creator asked it to take to say. */
    durationSeconds: integer("duration_seconds").notNull(),
    status: scriptStatus("status").default("generating").notNull(),
    /** Why the run failed, in words for the creator. */
    errorMessage: text("error_message"),
    /** The library passages the script cites, copied at the time of writing. While the row is `briefed`, the passages the story was planned on. */
    sources: jsonb("sources").$type<ScriptSource[]>().default([]).notNull(),
    /** Lower case, at most MAX_TAGS. What a shared script is found by. */
    tags: text("tags")
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    visibility: scriptVisibility("visibility").default("private").notNull(),
    sharedAt: timestamp("shared_at", { withTimezone: true }),
    /** The shared script this one was started from, while that one exists. */
    copiedFromId: uuid("copied_from_id").references((): AnyPgColumn => scripts.id, { onDelete: "set null" }),
    /** The creator's own script this one revised, while that one exists. */
    revisedFromId: uuid("revised_from_id").references((): AnyPgColumn => scripts.id, { onDelete: "set null" }),
    /** Which model wrote it ("openrouter:google/gemini-3.1-flash-lite"), and what the run used. */
    model: text("model"),
    usage: jsonb("usage").$type<Record<string, number>>(),
    ...timestamps,
  },
  (table) => [
    index("scripts_user_id_created_at_idx").on(table.userId, table.createdAt),
    index("scripts_shared_at_idx")
      .on(table.sharedAt)
      .where(sql`${table.visibility} = 'public'`),
    index("scripts_tags_idx")
      .using("gin", table.tags)
      .where(sql`${table.visibility} = 'public'`),
    check("scripts_public_is_ready", sql`${table.visibility} <> 'public' or (${table.status} = 'ready' and ${table.sharedAt} is not null)`),
  ],
)

export const postsRelations = relations(posts, ({ many }) => ({
  targets: many(postTargets),
}))

export const postTargetsRelations = relations(postTargets, ({ one }) => ({
  post: one(posts, { fields: [postTargets.postId], references: [posts.id] }),
  account: one(socialAccounts, { fields: [postTargets.socialAccountId], references: [socialAccounts.id] }),
}))

export type UserRow = typeof users.$inferSelect
export type SocialAccountRow = typeof socialAccounts.$inferSelect
export type PostRow = typeof posts.$inferSelect
export type PostTargetRow = typeof postTargets.$inferSelect
export const characterRole = pgEnum("character_role", ["character", "prop", "place"])
export const sheetStatus = pgEnum("sheet_status", ["none", "drawing", "drawn", "failed"])

/* The cast of a story: its characters, and the props and places that
   recur, each with its appearance in words and the features every picture
   must keep. A member has at most one design sheet at a time, an image in
   `media_assets` drawn by the studio; drawing it again keeps the earlier
   sheets, listed in order. Written only in lib/cast.ts. */
export const scriptCharacters = pgTable(
  "script_characters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scriptId: uuid("script_id")
      .notNull()
      .references(() => scripts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    role: characterRole("role").default("character").notNull(),
    /** How it looks, in words a picture could be drawn from. */
    description: text("description").default("").notNull(),
    /** What must stay the same in every picture, each feature placed. */
    features: text("features").default("").notNull(),
    /** Its place in the list, from 0. */
    sort: integer("sort").notNull(),
    /** The current design sheet. */
    sheetAssetId: uuid("sheet_asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    /** Sheets drawn before the current one, oldest first. */
    earlierSheetIds: uuid("earlier_sheet_ids")
      .array()
      .default(sql`'{}'::uuid[]`)
      .notNull(),
    sheetStatus: sheetStatus("sheet_status").default("none").notNull(),
    /** Why the last drawing failed, in words for the creator. */
    errorMessage: text("error_message"),
    ...timestamps,
  },
  (table) => [
    index("script_characters_script_id_sort_idx").on(table.scriptId, table.sort),
    index("script_characters_sheet_asset_id_idx").on(table.sheetAssetId),
  ],
)

export const frameStatus = pgEnum("frame_status", ["drawing", "drawn", "failed"])

/* The storyboard of a story: one picture per scene, drawn from the
   scene's visual direction with the cast's sheets beside it. A scene can
   be drawn again; every frame is kept, and the newest drawn is the one
   shown. The cue is a snapshot: when the script is edited and the scene's
   cue no longer matches, the frame is stale. Written only in lib/frames.ts. */
export const scriptFrames = pgTable(
  "script_frames",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scriptId: uuid("script_id")
      .notNull()
      .references(() => scripts.id, { onDelete: "cascade" }),
    /** The scene it was drawn for, counted from 1 (lib/script/rules.ts, scenes()). */
    sceneIndex: integer("scene_index").notNull(),
    /** The scene's visual direction as it was when the frame was drawn. */
    cue: text("cue").notNull(),
    /** What was sent to the picture model, once written. */
    prompt: text("prompt"),
    assetId: uuid("asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    status: frameStatus("status").default("drawing").notNull(),
    errorMessage: text("error_message"),
    ...timestamps,
  },
  (table) => [
    index("script_frames_script_id_scene_idx").on(table.scriptId, table.sceneIndex, table.createdAt),
    index("script_frames_asset_id_idx").on(table.assetId),
  ],
)

export const clipStatus = pgEnum("clip_status", ["recording", "recorded", "failed"])

/* The voice-over of a story: one clip per scene, the scene's words read
   aloud by the voice model in the chosen voice. A scene can be recorded
   again; every clip is kept, and the newest recorded is the one heard.
   The narration is a snapshot: when the script is edited and the scene's
   words no longer match, the clip is stale. Written only in lib/voice.ts. */
export const scriptAudio = pgTable(
  "script_audio",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scriptId: uuid("script_id")
      .notNull()
      .references(() => scripts.id, { onDelete: "cascade" }),
    /** The scene it reads, counted from 1 (lib/script/rules.ts, scenes()). */
    sceneIndex: integer("scene_index").notNull(),
    /** The words as they were read, plain. */
    narration: text("narration").notNull(),
    /** The voice it was read in. */
    voice: text("voice").notNull(),
    assetId: uuid("asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    /** How long it plays, measured from the recording. */
    durationMs: integer("duration_ms"),
    status: clipStatus("status").default("recording").notNull(),
    errorMessage: text("error_message"),
    ...timestamps,
  },
  (table) => [
    index("script_audio_script_id_scene_idx").on(table.scriptId, table.sceneIndex, table.createdAt),
    index("script_audio_asset_id_idx").on(table.assetId),
  ],
)

/* A storybook: a story's words and pictures laid out as a book to read.
   It is a copy, so it outlives the script it was made from. The book
   itself (cover, openings, style) is one value, read and saved whole
   (lib/storybook/rules.ts, bookSchema). Written only in lib/storybooks.ts. */
export const storybooks = pgTable(
  "storybooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The story it was made from, while that exists: a new cover is drawn in its look. */
    scriptId: uuid("script_id").references(() => scripts.id, { onDelete: "set null" }),
    book: jsonb("book").$type<Book>().notNull(),
    /** Goes up by one with every save. A save names the revision it began from. */
    revision: integer("revision").default(1).notNull(),
    /** Every picture the book can show: the story's frames as they were, then the covers drawn for it. */
    pictureIds: uuid("picture_ids")
      .array()
      .default(sql`'{}'::uuid[]`)
      .notNull(),
    /** Whether a cover is being drawn, and how the last drawing ended. */
    coverStatus: sheetStatus("cover_status").default("none").notNull(),
    coverAskedAt: timestamp("cover_asked_at", { withTimezone: true }),
    /** Why the last drawing failed, in words for the creator. */
    coverError: text("cover_error"),
    ...timestamps,
  },
  (table) => [
    index("storybooks_user_id_updated_at_idx").on(table.userId, table.updatedAt),
    index("storybooks_script_id_idx").on(table.scriptId),
    index("storybooks_picture_ids_idx").using("gin", table.pictureIds),
  ],
)

/* waiting → listening → choosing → ready | failed (lib/clipper/rules.ts,
   SOURCE_STATUSES). */
export const clipperSourceStatus = pgEnum("clipper_source_status", ["waiting", "listening", "choosing", "ready", "failed"])

/* A long video a creator brought to the Clipper, and where the studio is
   with it. The video and its sound are files in `media_assets`; the sound
   is what the transcriber hears, taken out of the video by the creator's
   browser. A step (listening, choosing) is held under a lease, so a
   worker that vanished is noticed and the step is taken again
   (lib/clipper/worker.ts). A source the creator deleted keeps its row for
   a day, without its files, because the day's allowance of sources is
   counted from these rows. Written only in lib/clipper/sources.ts. */
export const clipperSources = pgTable(
  "clipper_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The video. Null once it has been deleted. */
    videoAssetId: uuid("video_asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    /** The talk's sound, for the transcriber. Null until the browser has sent it. */
    soundAssetId: uuid("sound_asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    /** What the creator asked the clips to be about, if anything. */
    note: text("note").default("").notNull(),
    /** The longest clip to propose, in seconds (lib/clipper/rules.ts, LONGEST). */
    longestSeconds: integer("longest_seconds").default(90).notNull(),
    /** The language most of the talk is in, as the transcriber heard it. */
    language: text("language"),
    /** How long the video runs: as the browser measured it, or failing that where the transcript ends. */
    durationMs: integer("duration_ms"),
    status: clipperSourceStatus("status").default("waiting").notNull(),
    /** Why the last step failed, in words for the creator. */
    errorMessage: text("error_message"),
    /** How many times the step under way has been tried. */
    attempts: integer("attempts").default(0).notNull(),
    /** While a worker holds the step. One that has passed means the worker is gone. */
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    /** When the step may next be tried, after a failure. */
    runAt: timestamp("run_at", { withTimezone: true }),
    /** Each time clips were proposed, for the day's allowance. */
    proposedAt: timestamp("proposed_at", { withTimezone: true })
      .array()
      .default(sql`'{}'::timestamptz[]`)
      .notNull(),
    /** Which model proposed the clips, and what the last proposal used. */
    model: text("model"),
    usage: jsonb("usage").$type<Record<string, number>>(),
    /** When the creator deleted it. Its files, transcript and clips are gone from then. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("clipper_sources_user_id_created_at_idx").on(table.userId, table.createdAt),
    index("clipper_sources_in_progress_idx")
      .on(table.runAt)
      .where(sql`${table.status} in ('listening', 'choosing')`),
    index("clipper_sources_video_asset_id_idx").on(table.videoAssetId),
    index("clipper_sources_sound_asset_id_idx").on(table.soundAssetId),
  ],
)

/* What was heard in a source: every word with its times, in the one
   shape all transcribers are turned into. Kept apart from the source so
   that a list of sources stays light. Sentences are not stored: they are
   worked out from the words the same way every time (lib/clipper/rules.ts,
   sentences()). Written only in lib/clipper/sources.ts. */
export const clipperTranscripts = pgTable("clipper_transcripts", {
  sourceId: uuid("source_id")
    .primaryKey()
    .references(() => clipperSources.id, { onDelete: "cascade" }),
  /** Which transcriber heard it ("google:gemini-transcribe-1"). */
  service: text("service").notNull(),
  words: jsonb("words").$type<Word[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
})

/* proposed: a start and an end on a source, and nothing made of it.
   making → made | failed: the clip as a video file of its own. */
export const clipperClipStatus = pgEnum("clipper_clip_status", ["proposed", "making", "made", "failed"])

/* A clip: a start and an end on a source, with a title. The AI proposes
   them and the creator marks their own; nothing is cut until the creator
   asks. A made clip is a video in `media_assets`, and `made_from` is what
   it was made from, so a clip whose ends or shape have changed since
   reads as out of date. Written only in lib/clipper/clips.ts. */
export const clipperClips = pgTable(
  "clipper_clips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => clipperSources.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    title: text("title").notNull(),
    /** Why it stands alone, as the AI put it. Empty for a clip the creator marked. */
    reason: text("reason").default("").notNull(),
    /** "proposed" by the AI, or the creator's "own". */
    origin: text("origin").default("proposed").notNull(),
    /** Its place among the clips of its proposal, best first, from 0. */
    sort: integer("sort").default(0).notNull(),
    /** When the creator changed it. A proposal that was never changed gives way to the next proposal. */
    editedAt: timestamp("edited_at", { withTimezone: true }),
    /** The picture's shape: "upright-crop", "upright-blur" or "wide". A clip begins as filmed (DEFAULT_SHAPE, lib/clipper/rules.ts). */
    shape: text("shape").default("wide").notNull(),
    /** For a crop, which part of the picture shows, in hundredths: 0 is its left edge, 100 its right. */
    focus: integer("focus").default(50).notNull(),
    /** For a crop, how far its window is widened, in hundredths: 0 is the upright window alone, 100 the whole width of the picture. */
    spread: integer("spread").default(0).notNull(),
    /** Whether its words are written on the picture. */
    captions: boolean("captions").default(false).notNull(),
    /** The caption lines the creator put right, each by the place of its first word in the talk (lib/clipper/captions.ts). */
    captionEdits: jsonb("caption_edits").$type<Record<string, string>>().default({}).notNull(),
    status: clipperClipStatus("status").default("proposed").notNull(),
    /** The made clip. */
    assetId: uuid("asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    /** The start, end, shape, focus, spread and captions the made clip was made from. `spread` is absent for a clip made before windows could be widened; `captions` is absent or null for a clip made without them. */
    madeFrom: jsonb("made_from").$type<{
      startMs: number
      endMs: number
      shape: string
      focus: number
      spread?: number
      captions?: Record<string, string> | null
    }>(),
    /** Why it could not be made, in words for the creator. */
    errorMessage: text("error_message"),
    ...timestamps,
  },
  (table) => [
    index("clipper_clips_source_id_sort_idx").on(table.sourceId, table.sort),
    index("clipper_clips_asset_id_idx").on(table.assetId),
    check("clipper_clips_ends_after_it_starts", sql`${table.endMs} > ${table.startMs} and ${table.startMs} >= 0`),
  ],
)

export const creditRequestStatus = pgEnum("credit_request_status", ["pending", "approved", "declined"])

/* A creator asking for more credits, with their reason, and what the team
   answered. Someone reads each one by hand, because credits are given to
   the organisation's partners and nobody is charged for them. A creator
   has one request waiting at a time. Written only in lib/credits.ts. */
export const creditRequests = pgTable(
  "credit_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Why they ask, in their words. */
    reason: text("reason").notNull(),
    status: creditRequestStatus("status").default("pending").notNull(),
    /** What was added when it was approved. Null when the limit was lifted instead. */
    credits: integer("credits"),
    /** True when it was approved by lifting the creator's limit. */
    lifted: boolean("lifted").default(false).notNull(),
    /** What the team wrote back, for the creator to read. */
    reply: text("reply"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("credit_requests_user_id_created_at_idx").on(table.userId, table.createdAt),
    uniqueIndex("credit_requests_one_pending_idx")
      .on(table.userId)
      .where(sql`${table.status} = 'pending'`),
    index("credit_requests_pending_created_at_idx")
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending'`),
  ],
)

/* Every change to a creator's credits, and every spend of a creator who
   has no limit: the record an admin reads before answering a request, and
   the list a creator reads to see where theirs went.

   spend:  something was asked of the AI. `credits` is below zero.
   refund: the thing could not be made, and the spend it names came back.
   grant:  an admin added credits (or, below zero, took some away).

   The balance itself is `users.credits`. `counted` is false for a creator
   with no limit: the spend is written down and the balance did not move.
   Written only in lib/credits.ts. */
export const creditEvents = pgTable(
  "credit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    /** What the balance changed by, or would have for a creator with no limit. */
    credits: integer("credits").notNull(),
    counted: boolean("counted").default(true).notNull(),
    /** What was made (lib/credits/rules.ts, MADE). Null for a grant. */
    what: text("what"),
    /** The row it paid for: a script, a frame, a video. Not a foreign key, since that row may be deleted and the spend stays. */
    ref: uuid("ref"),
    /** For a refund, the spend it gives back. One refund for a spend, at most. */
    refundOf: uuid("refund_of").references((): AnyPgColumn => creditEvents.id, { onDelete: "cascade" }),
    /** For a grant: who gave it, the request it answered, and what they noted. */
    byUserId: uuid("by_user_id").references(() => users.id, { onDelete: "set null" }),
    requestId: uuid("request_id").references(() => creditRequests.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("credit_events_user_id_created_at_idx").on(table.userId, table.createdAt),
    index("credit_events_ref_created_at_idx").on(table.ref, table.createdAt),
    uniqueIndex("credit_events_refund_of_idx").on(table.refundOf),
    check("credit_events_kind", sql`${table.kind} in ('spend', 'refund', 'grant')`),
  ],
)

export type CreditRequestRow = typeof creditRequests.$inferSelect
export type CreditEventRow = typeof creditEvents.$inferSelect
export type StorybookRow = typeof storybooks.$inferSelect
export type ClipperSourceRow = typeof clipperSources.$inferSelect
export type ClipperTranscriptRow = typeof clipperTranscripts.$inferSelect
export type ClipperClipRow = typeof clipperClips.$inferSelect
export type MediaAssetRow = typeof mediaAssets.$inferSelect
export type ScriptAudioRow = typeof scriptAudio.$inferSelect
export type ScriptCharacterRow = typeof scriptCharacters.$inferSelect
export type ScriptFrameRow = typeof scriptFrames.$inferSelect
export type ScriptRow = typeof scripts.$inferSelect
export type ScriptStatus = ScriptRow["status"]
export type PostStatus = PostRow["status"]
export type PostTargetStatus = PostTargetRow["status"]
