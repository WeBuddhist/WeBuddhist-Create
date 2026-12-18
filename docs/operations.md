# Operations

How to run the studio in production: one Render web service with its own
Render Postgres and its own S3 bucket. The service is set up by hand in the
Render dashboard, the same way as the main site; nothing in this repository
creates it.

Two rules that are not negotiable:

- The studio's database and bucket are its own. Never point it at the main site's.
- Exactly one environment sends posts for a given database: the one with `PUBLISH_WORKER=on`. Never set that on a laptop whose `DATABASE_URL` is production's.

## First deploy

1. In Render: New, Web Service, choose this repository. Put it in the same region as the studio's database and enter the commands under "The service".
2. Add the environment variables (the list is under "Settings").
3. Point the studio's domain at the service, and set `APP_BASE_URL` to it (with `https://`, no trailing slash).
4. In the Firebase console (project `WeBuddhist-app`), under Authentication, Settings, Authorised domains, add the studio's domain. Make a new JSON key for the `webuddhist-create` service account for this environment ("Sign-in", below).
5. Create the S3 bucket (below).
6. Register the redirect URIs with each network ([platform-setup.md](platform-setup.md)).

Saving a setting on Render redeploys the service.

## The service

| In the Render dashboard | Value |
| --- | --- |
| Build command | `npm ci && npm run build` |
| Pre-deploy command | `npm run db:migrate` |
| Start command | `npm run start` |
| Health check path | `/api/health` |
| Instances | 1 |

With the pre-deploy command set, every deploy applies new migrations
before the new version takes traffic. If it is left empty, run
`npm run db:migrate` against the production database yourself before
deploying a schema change.

The service must stay on a plan that does not sleep, with one instance.
The publish worker runs inside it; a sleeping instance misses scheduled
posts. Two instances would be safe but pointless.

## Settings

Every setting, and what it is for, is in `.env.example` (a test keeps that
list complete). Set each one in the Render dashboard.

## Sign-in

People sign in with Firebase Authentication, in the Firebase project the
WeBuddhist apps share (`WeBuddhist-app`). In that project the studio only
adds things of its own. Never change a sign-in provider, a setting or a
user there: the apps depend on them.

- The studio's part of it: a web app registration named `WeBuddhist Create`, its domain under Authorised domains, and a service account `webuddhist-create` with the role **Firebase Authentication Admin**.
- That service account's key (`FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) can manage every account in the project, the apps' included. Each environment has its own key, so one can be withdrawn without the other: Google Cloud, IAM & Admin, Service accounts, `webuddhist-create`, Keys. Delete the downloaded file once the values are set.
- On Render, paste the private key as it is in the JSON file: one line, with its `\n` marks.
- A session lasts 14 days (Firebase's limit), then the person signs in again.
- To keep someone out, disable their account in the Firebase console (Authentication, Users). The studio notices within a minute. This also locks them out of the apps.
- Signing out of the studio does not sign anyone out of the apps.

## The bucket

A private S3 bucket used only by the studio, with an IAM user that can
reach only that bucket (`s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`,
`s3:AbortMultipartUpload`, `s3:ListMultipartUploadParts` on its objects).
Block all public access; the studio hands out signed links.

CORS, so browsers can upload straight to it. Without the exposed `ETag`
large uploads fail at the last step:

```json
[
  {
    "AllowedOrigins": ["https://<the studio's domain>"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"]
  }
]
```

Add a lifecycle rule that aborts incomplete multipart uploads after a day.
The studio cleans up after itself hourly, but this catches what it cannot
see.

## The Script tool

Scripts are written by an AI model, which the studio pays for by the
word, and may draw on the WeBuddhist library; a story's pictures (the
characters' design sheets and the storyboard's frames) are drawn by a
picture model, paid for by the picture, and its voice-over is read by a
Google speech model, paid for by the character. Writing and drawing go
through OpenRouter (https://openrouter.ai), one key in front of every
provider's models, on cheap Gemini models: a story's text costs a few
cents and each picture about four. The voice-over goes to Google
directly, because OpenRouter carries no Google speech model. Six
settings:

| Setting | What it is | Without it |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | The key for writing and drawing | The Script page says scripts cannot be written here, and the box is off; the script's page says pictures cannot be drawn here, and keeps the cast in words |
| `SCRIPT_MODEL` | Which model writes, as `provider:model`. Providers: `openrouter` (the model's id as OpenRouter names it) or `google` (a Gemini model directly, with the Google key) | The default in `lib/script/model.ts` |
| `IMAGE_MODEL` | Which model draws the sheets and the frames, on the same two providers | The default in `lib/script/model.ts` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | A Gemini API key from Google AI Studio, for the voice-over (and for either model when its setting names `google`) | The script's page says the voice-over cannot be recorded here |
| `SPEECH_MODEL` | Which model reads the scenes aloud, as `google:model` | The default in `lib/script/model.ts` |
| `LIBRARY_API_KEY` | The key for the library's API | Scripts are still written, without passages, and the page says so |

To change a model, set `SCRIPT_MODEL` or `IMAGE_MODEL` to another id
OpenRouter lists (https://openrouter.ai/models, with prices); Render
redeploys. Scripts already written are untouched (each row records which
model wrote it, in `scripts.model`). Pictures
and clips also need storage (`AWS_*`, as uploads do): a sheet, a frame or
a clip is a file in the bucket under `media/<user>/<asset>/generated.<ext>`,
and a `media_assets` row with `source = 'generated'` (kind `audio` for a
clip; nothing else in the studio makes or takes sound).

- **Cost.** One story is one run of the day's allowance but two agents: planning (up to eight calls) and writing (up to eight, plus a short one to name the script). Each row keeps the tokens it used (`scripts.usage`, the writing's figures overwriting the planning's). A creator can start 30 runs in 24 hours and one at a time; a revision is a run; both limits are in `lib/script/rules.ts` and `lib/scripts.ts`. Set a spending limit on the OpenRouter key as well (each key has its own, in OpenRouter's settings).
- **Pictures.** Proposing the look is one more call of the writing model (`lib/script/agents/cast.ts`). Each design sheet is one call of the picture model; each frame of the storyboard is one short call of the writing model (`lib/script/agents/frames.ts`, the prompt) and one of the picture model, with the sheets of the cast in the scene sent along as images. "Draw all scenes" is one request that draws every scene, four at a time (`FRAMES_AT_ONCE` in `lib/script/rules.ts`), so a twenty-scene story is twenty pictures. A creator can have 60 pictures drawn in 24 hours (`MAX_IMAGES_PER_DAY` in `lib/script/rules.ts`, counted from the `generated` rows of `media_assets` plus the frames being drawn). A sheet or a frame drawn again keeps the earlier one, and all of them count against the creator's storage quota until the member, the frame or the story is deleted. The OpenRouter key's spending limit covers these too.
- **The voice-over.** Each clip is one call of the speech model with one scene's words (5,000 characters at most), answered as a WAV of about 48 KB a second, which is kept in the bucket. "Record all scenes" is one request that reads every scene, three at a time (`CLIPS_AT_ONCE` in `lib/script/rules.ts`). A creator can have 60 clips recorded in 24 hours (`MAX_CLIPS_PER_DAY`, counted from the `generated` rows of `media_assets` of kind `audio` plus the clips being recorded). A clip recorded again keeps the earlier one, and all of them count against the creator's storage quota until the clip or the story is deleted. Set a spending limit on the Google key in Google's console.
- **The library key.** The same header would be accepted by the library's write routes. The studio only ever sends GET (`lib/library/client.ts`); ask the library's team for a read-only key all the same.
- **A deploy interrupts runs.** A script being written when the service restarts is lost; its page says the run was interrupted, ten minutes after it began, and offers the request again.
- **Node.** The AI SDK needs Node 22 or later (`engines` in `package.json`). Check the service's Node version on Render before the first deploy with this tool.
- **Long answers.** A run can take a couple of minutes and answers as it goes. If scripts stop arriving part-way while the row still ends up `ready`, something between the browser and the service is cutting long responses; the script is safe either way, and its page shows it.

Log lines begin with `script:`. `script: the run failed` is followed by
the provider's error; `script: the library search failed` means a search
did, and the script was written with what the other searches found.
A drawing that fails is recorded on the member or the frame for the
creator to read; `cast: could not record a failed drawing` or `frames:
could not record a failed drawing` means even that failed, and the member
or frame reads as failed five minutes after the drawing began
(`DRAW_TIMEOUT_MS`). `frames: could not read the sheet of` means a sheet
was not in the bucket when a frame was drawn; the frame was drawn without
it. A reading that fails is recorded on the clip in the same way; `voice:
could not record a failed reading` means even that failed, and the clip
reads as failed after the same five minutes.

## Before a network's review passes

Instagram, Facebook, Threads and YouTube each need the platform's review
before people outside the team can use them. The studio does not hide them
in the meantime: everyone sees the connect button, and the platform itself
turns away anyone who is not a tester of the developer app.

## Deleting someone's data

The studio's `/data-deletion` page and its privacy policy promise
that a request sent to the contact address is carried out as soon as
possible and within seven calendar days. That is also the limit YouTube's
rules set (Developer Policies III.E.4.g), and Google's reviewers read the
promise, so answer a request the day it arrives.

1. Check the request came from the address the person signs in with. If it came from another, ask them to write from that one.
2. See what would go: `npm run user:delete -- their@address`
3. Delete it: `npm run user:delete -- their@address --confirm`
4. Write back to say it is done. The command prints what to tell them.

It removes their files from the bucket, then their posts, connected
accounts, scripts and `users` row. A script they shared leaves the
directory; copies other creators made of it stay with those creators. It reads `.env.local`, so on a laptop it acts on
production: read step 2's answer before step 3. It refuses while one of
their posts is being sent; wait a few minutes. If the bucket cannot be
reached it deletes nothing from the database; run it again.

It does not touch posts already published on a network, or the person's
WeBuddhist sign-in in Firebase, which the apps share.

Disconnecting an account in the studio (**Publish, Accounts**) is
something people do themselves. For YouTube it is a smaller version of
this: the studio forgets what YouTube said about the channel (its name
and the rest) and the links to the videos it uploaded there, and tells
Google to revoke the grant. Posts already sent stay, shown as
disconnected. A draft or scheduled post loses the channel, and is deleted
if it was going only there. For every other network it only forgets the
sign-in; the account's name, its posts and their links stay.

The studio also disconnects a YouTube channel by itself, the same way,
when Google no longer accepts its sign-in: most often because the creator
removed the studio at security.google.com. It finds out by asking Google
about every connected channel once a day, and the same visit reads the
channel's name and picture again ([architecture.md](architecture.md),
"Accounts and tokens"). The privacy policy promises this to Google's
reviewers: deletion within 30 days of access being removed, and nothing
from YouTube kept past 30 days without being read again. It depends on
the worker running. If the worker is off for more than four weeks, a
channel whose first check afterwards fails is disconnected at once.
The log line is `[accounts] disconnected youtube account <id>: <why>`.

## Running a migration

Change `lib/db/schema.ts`, then `npm run db:generate -- --name <what-changed>`,
and read the SQL it wrote in `drizzle/`. The deploy applies it (see "The
service"). CI refuses a change to a migration that is already on `main`, and
a schema change that has no migration.

## The encryption key

`TOKEN_ENCRYPTION_KEY` opens every connected account's sign-in. Each
environment has its own (`.env.example` says how to make one). Keep a copy
somewhere safe outside Render. If it is lost or changed, the stored
sign-ins cannot be opened: every post fails with "needs reconnecting" and
every creator has to connect their accounts again. Nothing else is lost.

## LinkedIn's API version

LinkedIn's API is versioned by month and each version is retired after
about a year. The studio sends the version pinned in its LinkedIn adapter unless
`LINKEDIN_API_VERSION` says otherwise. When LinkedIn posts start failing with a version error, set it
to a current month (`YYYYMM`) and read LinkedIn's migration notes for
anything that changed in between.

## When something is wrong

| What you see | Likely cause | What to do |
| --- | --- | --- |
| Posts sit at "Publishing" or "Scheduled" past their time | The worker is not running | Check `PUBLISH_WORKER=on` and look for `[publish] worker started` in the logs after the last deploy |
| A post page says "Nothing is sending posts on this machine" | Same, as the app sees it | Same |
| An account shows "Needs reconnecting" | The network ended the sign-in (revoked, expired, password changed) | The creator connects it again; its old posts stay attached |
| Every account suddenly needs reconnecting | `TOKEN_ENCRYPTION_KEY` changed | Put the old key back |
| A target is "Unknown" | The request that makes the post broke off | The creator checks the account, then chooses "It did go out" or "Try again" |
| The Script page says "Scripts cannot be written here yet" | No key for the provider `SCRIPT_MODEL` names (`OPENROUTER_API_KEY` by default) | Set the key ("The Script tool") |
| A script fails with "The AI service is busy just now" | The provider's rate limit, or it is overloaded | Wait; if it keeps happening, raise the limit in the provider's console. `script: the run failed` in the logs has the provider's words |
| Some scenes of "Draw all" or "Record all" fail with "The AI service is busy just now" | More are asked for at once than the provider's rate limit allows | Lower `FRAMES_AT_ONCE` or `CLIPS_AT_ONCE` in `lib/script/rules.ts`, or raise the limit in the provider's console |
| A script fails with "The AI service refused the studio's key" | The provider's key is wrong, withdrawn, or out of credit | Set a working key |
| Scripts are written but cite nothing, and the page says the library is not connected | `LIBRARY_API_KEY` is missing | Set it |
| Scripts cite nothing though the key is set | The library is slow or down (`script: the library search failed`), or the topic's words are not in any text | Nothing to fix in the studio; try the request with other words |
| A script page says the run was interrupted | The service restarted during the run | The creator presses "Try again" |
| Uploads fail at once | The bucket's CORS does not allow the studio's origin | Fix the CORS rule |
| Large uploads fail at the end | CORS does not expose `ETag` | Add it to `ExposeHeaders` |
| Instagram, Facebook or Threads fail with a download error | The network could not fetch the file from the signed link | See "Networks that fetch files" |
| YouTube: "used up today's upload allowance" | The project's daily allowance of 100 uploads | Wait for midnight Pacific time; if this keeps happening, ask Google for more through the audit and quota form ([platform-setup.md](platform-setup.md)) |
| YouTube video is "Locked as private" | A restriction on that channel or video, not the API | The creator appeals in YouTube Studio |
| A connected YouTube channel disappears from Accounts | Google stopped accepting its sign-in (the creator removed the studio in their Google account, or the grant ended), and the daily check disconnected it | Nothing to fix; the creator connects it again. `[accounts] disconnected youtube account` in the logs says why |
| Every connected YouTube channel disappears after a week | The Google app is still in "Testing", where every sign-in ends after seven days | Publish the OAuth app in Google Cloud |

The logs say what the worker did on each pass that did anything:
`[publish] released 1 scheduled, recovered 0, ran 2`.

To run a pass by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<the studio's domain>/api/cron/publish
```

### Networks that fetch files

Instagram, Facebook and Threads do not accept an upload; they download the
file from a link. The studio gives them a signed S3 link that works for two
hours. This has been tested against stand-ins, not yet against the real
networks. If a network refuses signed links, the change is in one place:
`pullUrl` in `loadJob` (`lib/publish/worker.ts`), which could instead copy
the file to a short-lived public prefix.
