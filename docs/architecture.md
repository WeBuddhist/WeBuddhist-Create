# Architecture

How the studio's tools work. Most of this page is the Publish tool: read
it before changing anything under `lib/publish/`, `lib/posts.ts` or
`lib/media.ts`. The Script tool has [its own section](#the-script-tool),
and so has [the Clipper](#the-clipper). How the interface is offered in
several languages is under [Languages](#languages).

## The pieces

```
browser ── signed PUT / parts ──▶ S3 (private bucket)
   │                                ▲ signed GET (networks that fetch)   ▲ bytes (networks we push to)
   ▼                                │                                    │
Next.js on Render (one always-on web service)
   ├─ pages and Server Actions   compose, save, publish now, schedule, retry
   ├─ Route Handlers             upload steps, network sign-in round trip, post status
   └─ publish worker             every 15 s: start due posts, send them, check on them
   ▼
Postgres (the studio's own)
```

The studio has its own database and its own bucket. It never reads or
writes the main site's.

## A post's life

A **post** is text plus optional files. It goes to one or more connected
accounts; each of those is a **target** (`post_targets`), and the targets
are what actually move.

| Post status | Meaning |
| --- | --- |
| `draft` | Being written. The only status in which it can be edited. |
| `scheduled` | Waiting for its time. Can be moved, or taken back to `draft`. |
| `publishing` | At least one target is still moving. |
| `published` / `partial` / `failed` | Every target has finished: all, some or none of them succeeded. |

The last four are never set by hand. `settlePost` (in
`lib/publish/worker.ts`) derives them from the targets.

| Target status | Meaning |
| --- | --- |
| `pending` | Chosen; the post has not started. |
| `queued` | Waiting for the worker, due at `run_at`. |
| `publishing` | A worker holds it, under a lease (`locked_until`). |
| `processing` | The network has it and is still working (video). The worker asks again at `run_at`, using `remote_handle`. |
| `published` / `failed` | Done. |
| `uncertain` | An attempt ended and nobody knows whether the post went out. |

`uncertain` is deliberate. If the request that creates a post breaks off
(a crash, a dropped connection), sending it again could post twice. So the
target stops there and the creator settles it: "It did go out" or "Try
again". Nothing is ever retried automatically unless the adapter knows the
post was not made.

Every change of a target's status is recorded in `post_target_events`.

## The worker

`runDueWork` in `lib/publish/worker.ts` is the only code that sends
anything to a network. One pass:

1. **Release**: scheduled posts whose time has come become `publishing`; their targets become `queued`.
2. **Recover**: a target still `publishing` after its lease ran out belonged to a worker that died. With a `remote_handle` it resumes; without one it becomes `uncertain`.
3. **Claim**: due targets are taken with `FOR UPDATE SKIP LOCKED`, a few at a time, one at a time per account.
4. **Run**: each goes to its network's adapter.
5. **Settle**: each post's status is worked out from its targets.

It works from the database alone, so two workers can run at once (as
happens for a moment during a deploy) without sending anything twice.

The worker's clock is `lib/publish/ticker.ts`, started by
`instrumentation.ts` inside the web server, and **only where
`PUBLISH_WORKER=on`**. A machine without that setting can use the app but
never sends anything on a timer. Once an hour the same clock removes
abandoned uploads, renews sign-ins that are close to expiring, and asks
YouTube again about each channel that is due (see "Accounts and tokens").
The same clock takes up the Clipper's steps that are due (see "The
Clipper").

## Networks

A network is two files under `lib/publish/networks/<id>/`:

- `rules.ts`: what the network accepts (lengths, media, settings) and how an account is connected. Pure data and functions, imported by the browser and the server alike, so the composer and the server run the same checks.
- `adapter.ts`: how to sign in and post. Server-only.

Adding a network is those two files plus one line each in
`lib/publish/registry.ts` and `lib/publish/adapters.ts`. The composer, the
accounts page and the worker name no network; they are driven by the rules.

An adapter says how an attempt ended by what it throws
(`lib/publish/types.ts`):

| Thrown | The worker does |
| --- | --- |
| `RetryableError` | Tries again later, up to five times |
| `FatalError` | Marks the target `failed`, with the message shown to the creator |
| `ReauthError` | Marks the target `failed` and the account "needs reconnecting" (a YouTube channel is then disconnected within the hour) |
| `UnknownOutcomeError`, or anything else while publishing | Marks the target `uncertain` |

How each network takes a post:

| Network | Sign-in | How a post is made |
| --- | --- | --- |
| WeBuddhist Studio | The studio's own (see below) | Pictures are uploaded, then one request creates the post in the space. A video is sent to the Studio's storage, then one request makes a reel, which is checked until the Studio has processed it. |
| Bluesky | Handle and app password | Files are uploaded, then one request creates the post. Video goes through Bluesky's video service first. |
| LinkedIn | OAuth | Files are uploaded (video in parts), then one request creates the post. |
| YouTube | OAuth (Google) | A resumable upload: the session is opened, then the file is sent in 16 MiB pieces read from S3. An interrupted upload carries on where it stopped. |
| Facebook Pages | OAuth | Facebook fetches files from a signed S3 link. One request creates the post; video is then checked until ready. |
| Instagram, Threads | OAuth | A "container" is made (the network fetches the files), then published once it is ready. A container can be published only once, so this step is safe to repeat. |

## Accounts and tokens

A connected account is a row in `social_accounts`. Its tokens are sealed
with AES-256-GCM before they are stored (`lib/crypto.ts`), under a key
derived from `TOKEN_ENCRYPTION_KEY` and bound to the account's own row, so
a ciphertext copied to another row will not open. They are opened in one
place, `getFreshAccessToken`, which also renews a token that is about to
expire while holding a lock on the row.

Disconnecting an account (`disconnectAccount` in `lib/posts.ts`) always
forgets its tokens. On most networks that is all: the row stays, marked
`disconnected`, its posts keep their links, and connecting the same
account again renews the same row.

A network whose rules set `forgetsOnDisconnect` (YouTube alone) goes
further, because YouTube's developer policies require what it told the
studio to go. The row stays but is left nameless: its id at the network,
name, handle, picture, link and permissions are wiped. What happens to a
post that names it depends on whether the post has been sent:

- A draft or a scheduled post loses the account. If it was going nowhere
  else it is deleted, with the files only it used; if it also goes to
  other accounts it stays and goes out to them.
- Any other post stays, text, files and outcome, and loses only what
  YouTube said about it: the video's id and link, and the handle of an
  upload still in progress. It shows the account as disconnected
  (`accountConnected` in a post's targets; a greyed mark on the post's
  card in the gallery).

Connecting the channel again starts a new row, so those posts stay
disconnected. The adapter's `revoke` step then tells Google the grant is
over.

YouTube's policies also say what may be kept while a channel stays
connected, and `recheckAccounts` (`lib/publish/recheck.ts`) is where the
studio keeps to them. It visits each connected channel once a day
(`social_accounts.checked_at` says when it last did):

- It renews the token whatever time is left on it. That is the question
  "does the grant still stand?". When Google answers `invalid_grant` (the
  creator removed the studio at security.google.com, or the grant ended
  some other way) the channel is disconnected on the spot, by the same
  `disconnectAccount` as the creator's own button. A channel already
  marked "needs reconnecting" by a failed post goes the same way, on the
  next hourly pass. Policy III.D.2.3: delete as soon as possible, within
  30 days at most.
- It reads the channel again (the adapter's `recheck`) and writes down
  its name, handle and picture as they are now; a video that is no longer
  on YouTube loses its id and link, and its post stays. Policy III.E.4.c:
  nothing from YouTube is kept past 30 days unless it was read again.
- A channel whose check has failed for 29 days, for any reason, is
  disconnected as well: what could not be read again may not be kept.

A check that fails for a passing reason (Google down, the day's quota
used up) is logged and tried again on the next pass. Each check costs one
unit of YouTube quota, and one more for every fifty videos sent to the
channel. The privacy policy states these times; change the two together.

On the other networks, a post still scheduled for a disconnected account
stays as it is and fails when its time comes, saying the account is no
longer connected.

Networks with their own sign-in page go through `/api/connect/<network>/start`
and `/callback` (`lib/publish/oauth.ts`): a random state and a proof key
are sealed into a ten-minute cookie and checked when the creator returns.

WeBuddhist Studio (`ConnectInfo` of kind `session`) takes the studio's own
sign-in as its own (`lib/publish/session-connect.ts`), so nobody signs in
twice. As a creator signs in, `app/api/session/route.ts` trades the fresh
Firebase ID token at the Studio's API for the Studio's own tokens. Those
are kept in a sealed cookie of their own (`studio_link_studio`, bound to
the user, lasting as long as the Studio's refresh token and dropped at
sign-out), and they replace the tokens on every `social_accounts` row of
the creator's there that is not disconnected, which is what keeps a
connection alive: the Studio never renews its refresh token. The Studio is
then asked which spaces the author may post in, and each one the creator
has never had here becomes a row (the space's id as `external_id`)
holding the same tokens, with nothing for them to press. The Accounts
page asks again from the cookie each time it is opened, so a space they
were added to since is connected too. A space they disconnected keeps its
row, marked so, and is never connected again by itself: the card lists it
with a button. No Studio
account is made at sign-in for someone the Studio does not know. They,
and anyone the Studio was not answering for, get one button on the card
instead, which opens the Google or Apple window they signed in with
(`components/publish/session-connect.tsx`) and makes the same cookie from
the token it returns, once that is checked to be the signed-in person's.
Creating a post or a reel there is one request that cannot
be repeated; one that breaks off leaves the target `uncertain`, as on every
network. Posting from here into the Studio is described from the Studio's
side in `docs/webuddhist-studio-integration.md`.

## Uploads

Files never pass through the web server (`lib/media.ts`):

1. The browser says what it wants to upload. The server checks type, size and the creator's quota and answers with a signed address (one request up to 32 MB, otherwise parts of 8 MB).
2. The browser sends the bytes straight to S3.
3. The browser says it is done. The server reads the real size back from S3 and the type from the file's first bytes, and only then marks the file ready. A file that is not what was announced is deleted.

Width, height and duration for video come from the browser and are used
for advice only.

## The Script tool

A creator says what story they want to tell and how long it should run.
An AI agent plans the story, the creator reads and edits the plan, and a
second agent writes the script from it. Either of them may search the
WeBuddhist library so that what the story says of a text is real. After
the script, a third agent proposes how the story is to be
drawn and who is in it, and a picture model draws a design sheet for
each character once the creator has approved the look; then a fourth
writes the prompt of each scene and the picture model draws a frame per
scene, with the sheets beside it, into a storyboard; and a speech model
reads each scene aloud, in a voice the creator chooses, into a voice-over
whose clips time the scenes. Read this before changing anything under
`lib/script/`, `lib/library/`, `lib/scripts.ts`, `lib/cast.ts`,
`lib/frames.ts` or `lib/voice.ts`. Why it is built this way, with what
was measured on the library's API, is in
[script-research.md](script-research.md).

```
browser ── POST /api/scripts/generate { stage } ──▶ Route Handler
   ▲   lines of JSON: started, searching, found,     │
   │   brief | text, done/failed                     ▼
   │                                   lib/script/agents/
   │                                     story.ts    plans: idea + length ──▶ brief          ┐ search_library
   │                                     script.ts   writes: brief + passages ──▶ script     ┘ (library-tool.ts)
   │                                     cast.ts     brief + script ──▶ style, palette, cast    no tools
   │                                     draw.ts     look + one member ──▶ a design sheet       Google picture model
   │                                                 look + a scene's prompt + sheets ──▶ a frame
   │                                     frames.ts   scene + look + cast in it ──▶ the frame's prompt  no tools
   │                                     voice.ts    a scene's words + language + voice ──▶ a clip     Google speech model
   │                                          │
   │                                   lib/library/search.ts ──▶ lib/library/client.ts ──▶ library API (GET only)
   │                                          │
   ├── the script's page ◀── lib/scripts.ts ──▶ Postgres `scripts`  (brief, body, revised_from_id, style, palette, format, look_approved_at, voice)
   │        │                lib/cast.ts    ──▶ Postgres `script_characters` ──▶ `media_assets` (source 'generated') ──▶ the bucket
   │        │                lib/frames.ts  ──▶ Postgres `script_frames`     ──▶ `media_assets` (source 'generated') ──▶ the bucket
   │        │                lib/voice.ts   ──▶ Postgres `script_audio`      ──▶ `media_assets` (source 'generated', kind 'audio') ──▶ the bucket
   │        ├── POST /api/scripts/[id]/cast                         proposes the look
   │        ├── POST /api/scripts/[id]/characters/[id]/draw         draws one sheet, after the answer
   │        ├── POST /api/scripts/[id]/frames { scenes? }           draws a frame per scene, four at a time, after the answer
   │        └── POST /api/scripts/[id]/voice { scenes? }            records a clip per scene, three at a time, after the answer
```

The Write page (`/studio/script`) is a chat: `components/script/script-chat.tsx`
draws the thread from shadcn's chat components, and
`components/script/use-generate.ts` holds it as a list of turns, one per
stage asked for. A request plans a story and answers with a **plan card**
(`components/script/brief-card.tsx`): the sentence the story means, its
character, its setting, the six beats and the teaching, each a box the
creator can edit. "Write the script" sends the plan back as edited and the
script streams under the card; "Try another story" plans the same request
again as a new script. "Revise" under a finished script opens a box for
what should change (`components/script/revise-form.tsx`), and a new
script is written from the same plan with those notes in front of the
writer. The thread lives in the page only. What
lasts is the `scripts` rows, so a finished turn reads its script from
`/api/scripts/<id>`, and a story planned but not written can be taken up
again from its page ("Go on with this story", which opens the Write page
with `?resume=<id>` and the plan card open).

The way around the studio is a sidebar down its left side
(`components/studio/studio-sidebar.tsx`, from the list in
`components/studio/tools.ts`): Home, then each built tool's name over its
own pages, the tools still to come, and at the foot the docs, the
appearance and the account. A tool's pages are `places` on the tool in that
list, each with an icon and a line on what is there: Write, My scripts,
Storybooks and Directory for this tool, Post, Gallery and Accounts for
Publish. Below `lg` the sidebar is a drawer opened from a slim bar along the
top (`components/studio/studio-drawer.tsx`). The Write page is marked
`data-fill-screen`, and the shell (`components/studio/studio-shell.tsx`)
then makes the page and its footer one screen tall together, so only the
thread scrolls.

### A run, in stages

One `scripts` row is one story, and goes `generating` (planning) →
`briefed` → `generating` (writing) → `ready` or `failed`. The route takes
a `stage` (`generateInput` in `lib/script/rules.ts`):

1. **`brief`**: the route checks who is asking and that a model is set up, then `startScript` opens a row as `generating`. It refuses a second run while one is going. `writeBrief` plans the story; `finishBrief` saves the brief and the passages it read, and the row is `briefed`, waiting.
2. **`script`**: the creator sends the row's id and the brief as they edited it. `startFromBrief` saves the edited brief and turns the row `generating` again (a `failed` row that still has its brief is taken too, so a writing that failed can be tried again). It is the same run as the planning, not another of the day's 30. `writeScript` writes and `finishScript` saves the script and turns the row `ready`.
3. **`revise`**: `reviseScript` opens a new row, a new run, with the same request, length and brief, and `revised_from_id` pointing at the finished script. The writer is given the earlier script and the creator's notes, which cannot be empty. Then as the `script` stage.

A row turns `failed` with a reason the creator can read. Every ending is a
compare-and-set on `generating`, so a run that ends twice, or after its
script was deleted, changes nothing. A run is timed from `updated_at`,
which every stage touches when it begins.

The run belongs to the server, not to the page: the route hands it to
`after()`, so closing the tab does not stop it. A page opened on a script
that is still `generating` asks `/api/scripts/<id>` every three seconds
(`components/script/use-script.ts`), as does one with a sheet or a frame
being drawn or a clip being recorded. The asking is keyed on what is in
progress, so when the page is rendered again with more begun (the frames
just asked for, say, after an earlier drawing on the same page) it asks
at once rather than keeping the earlier, finished answer. A run cut off
by a deploy never reports back; a row still `generating` after ten
minutes reads as failed.

### The agents

Each agent is one file under `lib/script/agents/`, exporting one function
that takes typed input and returns typed output, and is given only the
artefacts of the stage before it, never the conversation. What they share
is in `run.ts` (the events they report, their limits, `explain()` for a
failure's words) and `library-tool.ts` (the search tool and the shelf the
passages are kept on).

- **The story agent** (`story.ts`, `writeBrief`) takes the idea and the length and answers with a brief, as a typed object (`briefSchema` in `lib/script/rules.ts`): what the story means in one sentence, the main character and what they want, the setting, the six beats the team's coach taught (hook, conflict, journey, turning point, transformation, lesson) and the teaching behind it. Its instructions carry the story standards: one meaning, a character with a want, every turn following from the last, emotion from events not from telling, a world a picture could hold.
- **The script agent** (`script.ts`, `writeScript`) takes the brief, the passages the story agent read (under the same keys), and for a revision the earlier script and the creator's notes. It writes the six beats into the scenes in order.

The story and script agents have one tool, `search_library`, and decide
for themselves whether to call it, with which words, and whether to call
it again (five searches at most in a run). The tool takes one to six
queries of a word or two each, because the library's search matches every
word of a query exactly ([script-research.md](script-research.md)). For
each call `lib/library/search.ts` runs the queries side by side, merges
the hits, keeps English texts, at most three passages a text and twelve
in all, fetches their full words, and answers with passages named `p1`,
`p2`, … and the number of hits per query, so the model can see which
words found nothing.

The script cites a passage by writing its name after the words that draw
on it: `[[p3]]`. The length asked for becomes a number of words at 140 a
minute (`lib/script/rules.ts`), and the script follows the language of the
request. The script gives the essence of a passage in its own voice, as a
speaker would, never its words in quotation marks: a listener is hearing a
story, and the full passage sits beside the script for the creator to
check the sense against (decided 15 December 2026, after the first scripts
read as recitation).

Before each paragraph the model writes the scene's notes, each on a line
of its own and in any order: `[Visual: a monk sweeping a courtyard at
dawn, wide shot]` is what is on screen while the paragraph is spoken, in
English, in one style for the whole script; `[Audio: a single bell, then
wind]` is the music and sound under the words; `[Text: Patience]` is a
line written over the picture, and most scenes have none. A paragraph is
one scene of the video the script may become, and the notes stay in the
body with the words. `scenes()` in `lib/script/rules.ts` turns the body
into scenes, each with its three notes, its words and when it begins and
ends at 140 words a minute; that is what the storyboard's cards
(`components/script/storyboard-column.tsx`, with the scene's parts from
`components/script/scenes.tsx`) show, in the three sections the
creators who make videos asked for (visual direction, on-screen text,
voice-over and audio), and what a video tool will read. The Script tab
shows the words alone. The Script view,
the word count and every copy of the words leave the notes out
(`withoutCues`). Why this shape, from what the script-to-video
tools do, is in [script-research.md](script-research.md).

Only the model's last step is the script, and its first line, `# Title`,
is its title. A second, short call labels it: tags and language. If that
call fails the script is kept, without tags.

### The look and the cast

A finished script's page is a **board** (`components/script/board.tsx`):
four tabs, left to right as the story was made. **Story** holds the plan;
**Script** holds the words, as a script or as scenes, with the sources
beside them in a panel that scrolls on its own (below them on a narrow
screen; `components/script/script-with-sources.tsx`); **Characters** holds the look and the cast;
**Storyboard** holds a card per scene, with its frame and its clip.
Each tab is the stage's name alone. One stage
is shown at a time, the Script first; the others stay in the page while
hidden, so a sheet being drawn or a scene being recorded goes on when
the creator looks elsewhere. The stages are fixed, and what varies is
what is in them.

The look is how every picture of the story is made: a **style** (the
medium and its texture, the line, the light, in words a picture model
follows), a **palette**, and the **format** (`16:9`, `9:16` or `1:1`, the
video's shape). The cast is every character, and every prop and place
that recurs, each with a description a picture could be drawn from and
the **features** that must stay the same in every picture, each placed
("a mala on the left wrist"). Both are proposed at once by the cast agent
(`lib/script/agents/cast.ts`, `castStory`): it reads the brief and the
script, has no tools, and answers a typed object (`castSchema` in
`lib/script/rules.ts`), writing in English whatever the script's language
because picture models read English best. `POST /api/scripts/[id]/cast`
runs it and replaces what the look held (`proposeCast` in `lib/cast.ts`).

The creator edits the look and every member (server actions in
`app/[locale]/studio/script/actions.ts`), adds and removes members (twelve at
most), then **approves the look**: `approveLook` in `lib/scripts.ts`
stamps `look_approved_at`, which fixes the style and is what lets sheets
be drawn, because a face fixed in words costs a sentence and the same
face fixed after the pictures costs every picture again. Until a sheet
is drawn the look can be reopened; once one is, it stays, and a new look
is a new story.

A **design sheet** is one picture of one member: a character three times
(front, side, smiling), a place or an object from three sides, on a plain
ground, drawn by the picture model (`IMAGE_MODEL`,
`imageModel()` in `lib/script/model.ts`) from the prompt `sheetPrompt`
builds in `lib/script/agents/draw.ts`: style and palette first, then the
member's words as the creator left them, following the rules pictures are
drawn by (what is there, not what is not; counts and placements; texture,
not genre; one meaning a sentence). Every later picture of the story will
be drawn with the sheets beside it, so the character stays the same.
`POST /api/scripts/[id]/characters/[id]/draw` marks the member `drawing`
(`startSheet`: the look must be approved and the member not already
drawing), answers, and draws after the
answer with `after()`. `finishSheet` writes the bytes to the bucket and a
`media_assets` row with `source = 'generated'` (`createGenerated` in
`lib/media.ts`), and the member turns `drawn`; the sheet it had before
joins `earlier_sheet_ids`, so nothing drawn is lost. `failSheet` records
why there is no sheet. Each move is a compare-and-set on `drawing`, as a
script's are, and a drawing that never reports back reads as failed after
five minutes. The page polls `/api/scripts/<id>` while any member is
drawing, as it does while the script is written: the script's view
carries the look and the cast, with a signed link to each sheet
(`LookView` in `lib/scripts.ts`).

A member's sheets go with it when it is removed, and a story's with the
story; the media clean-up spares any asset a member still names.
Deleting a user takes all their `media_assets` rows from the bucket,
sheets included.

### The storyboard

A **frame** is one picture of one scene, drawn in the look with the
sheets of the cast in the scene shown to the picture model beside the
prompt, so a character looks in the frame as it does on its sheet. Every
write of the `script_frames` table is in `lib/frames.ts`: a row per
drawing, with the scene's index, the visual direction it was drawn for
(`cue`, a snapshot), the prompt that was sent, the asset, and a status
`drawing` → `drawn` or `failed`, moved by compare-and-set as a sheet's is.
Frames are never overwritten: drawing a scene again adds a row, the page
shows the newest drawn and lists the earlier ones, and a frame is gone
only when the creator removes it or the story goes.

`POST /api/scripts/[id]/frames` takes `{ scenes: [index, ...] }`, or
nothing for every scene. `startFrames` refuses before the look is
approved, skips a scene already being drawn, and counts the scenes asked
for, with the frames being drawn now, against the creator's 60 pictures a
day before opening a row per scene. It also finds the cast in each scene
(`castIn` in `lib/script/rules.ts`: a member whose name, minus its
article, is in the direction or the words), five at most, with their
sheets' keys in the bucket. The route answers 202 and draws after the
answer with `after()`, four scenes at a time (`FRAMES_AT_ONCE`) so the
picture model is not asked for everything at once. `rolling`
(`lib/rolling.ts`) begins the next scene as soon as any one ends, so
frames can arrive out of order. The limit is for one request: two
creators drawing whole stories draw eight at a time between them. For
each scene, the frames agent
(`lib/script/agents/frames.ts`, `writeFramePrompt`) reads the scene, the
look and the cast in it and writes one paragraph under 150 words in
English, following the rules pictures are drawn by and naming the cast as
their sheets do; `notePrompt` records it; `referenceSheets` reads the
sheets' bytes; `drawFrame` in `draw.ts` sends the look, the paragraph and
which sheet is whose, with the sheets as files beside the prompt; and
`finishFrame` keeps the picture as a `generated` asset. A drawing that
fails is recorded on its frame, and one that never reports back reads as
failed after five minutes, as a sheet does. Time spent waiting for a turn
does not count: while the run is alive it marks the waiting frames every
minute (`keepFramesWaiting`), and if the server stops, they read as failed
like any other. The page polls while any frame is drawing.

The script's view carries every frame (`frames` in `ScriptView`,
`FrameView` in `lib/frames.ts`), each with `stale`: true when the
scene's visual direction no longer equals the frame's cue, or the scene
is no longer there (scenes are matched by index, so a paragraph added or
removed shifts the ones after it). The Storyboard column
(`components/script/storyboard-column.tsx`) is a card per scene, with
when the scene begins and ends and two sides, beside each other where
the card is wide enough: what is seen (`scene-frame.tsx`) and what is
heard (`scene-clip.tsx`, under The voice-over below). The seen side is
the frame, the visual direction, the on-screen text, and for the owner
Draw, Redraw or Draw again, Remove, the prompt and the earlier frames;
"Draw all scenes" and then "Draw the missing" send the route one
request; frames of scenes the script no longer has are listed apart.
The script is copied from one Copy menu at the top of its page
(`components/script/copy-menu.tsx`): Text, Scenes or Storyboard.
Storyboard is the scenes table with a column of signed links to the
pictures, where there are any (`scenesAsText` with pictures), good for
an hour; it cannot be chosen until a scene has a picture or a clip. The format of the
frames is the look's, fixed when the look is approved, because the
sheets are drawn in it too.

A story's frames go with the story, and the media clean-up spares any
asset a frame names.

### The voice-over

A **clip** is one scene read aloud: the scene's words as plain text
(`narrationOf` in `lib/voice.ts`: no cues, no marks, no Markdown, one
line), in the voice chosen for the story. Every write of the
`script_audio` table is in `lib/voice.ts`: a row per recording, with the
scene's index, the words it read (`narration`, a snapshot), the voice, the
asset, how long it plays (`duration_ms`) and a status `recording` →
`recorded` or `failed`, moved by compare-and-set as a frame's is. Clips
are never overwritten: recording a scene again adds a row, the page plays
the newest recorded and lists the earlier ones, and a clip is gone only
when the creator removes it or the story goes.

The voice is a column of `scripts` (`voice`, one of `VOICES` in
`lib/script/rules.ts`: Gemini's prebuilt voices by name, Kore by default),
written by `chooseVoice` in `lib/scripts.ts` and read into every clip
opened from then on; clips already recorded keep the voice they were read
in, which is on their row. The page shows a choice at once and keeps
showing it until its refreshed copy of the script arrives (`useVoice` in
`storyboard-column.tsx`, with `useOptimistic`), and a recording asked for
meanwhile waits for the choice to be saved. `POST /api/scripts/[id]/voice` takes
`{ scenes: [index, ...] }`, or nothing for every scene. `startClips`
refuses a scene longer than 5,000 characters of plain words and skips a
scene already being recorded. The route answers 202 and reads
after the answer with `after()`, three scenes at a time
(`CLIPS_AT_ONCE`), by the same `rolling` as the frames: the voice agent
(`lib/script/agents/voice.ts`, `speakScene`) asks the speech model for a
WAV of the words in the script's language, with no instruction on
how to read, since a description of the reader pulls the model away from
the chosen voice; the clip's length is read from the WAV's header
(`audioDurationMs` in `lib/media-sniff.ts`); `finishClip` keeps the sound
as a `generated` asset of kind `audio`, the first such kind: uploads still
refuse sound, and a sound is never on a post (`postable` in
`lib/media-rules.ts` keeps it out of the composer, the drafts and the
worker). A reading that fails is recorded on its clip, and one that never
reports back reads as failed after five minutes, as a frame does, with
the wait for a turn left out in the same way (`keepClipsWaiting`). The
page polls while any clip is recording.

The script's view carries every clip (`audio` in `ScriptView`,
`ClipView` in `lib/voice.ts`), each with `stale`: true when the scene's
words are no longer the ones it read, or the scene is gone. **The times
become real:** `scenes(body, measuredMs)` in `lib/script/rules.ts` takes
how long each scene's newest clip of its present words plays
(`measuredDurations`), and when every scene has one the start and end of
each scene are the recordings' instead of the word count's, with
`measured` set on each scene. The board computes the durations once and
hands them to the storyboard's cards, so the same times are everywhere;
the Copy menu's Scenes and Storyboard use them too, and the
storyboard's table gains a column of signed links to the clips. The
clips are on the storyboard's cards, not in a tab of their own. Above
the cards are "Record all scenes" and then "Record the missing", and a
button that names the voice and opens the choice of one
(`components/script/voice-choice.tsx`), each voice with a sample to hear
first (a committed file, `public/voices/<key>.mp3`, recorded once by
`scripts/record-voice-samples.mjs`, so listening costs nothing; a new
voice needs one). The heard side of a card
(`components/script/scene-clip.tsx`) is a player, the clip's voice, a
link to save the sound, the words and the audio note, and for the owner Record, Record again or Record the new words, Remove, and the
earlier clips; clips of scenes the script no longer has are listed
apart.

The player (`components/script/sound-player.tsx`) is the studio's own: a
hidden `<audio>` under a wave of dots that is also the slider. The
loudness it draws comes from `GET
/api/scripts/[id]/voice/[clipId]/levels` (`clipLevels` in `lib/voice.ts`,
`audioLevels` in `lib/media-sniff.ts`), read from the WAV when asked and
kept by the browser for good, since a clip's sound never changes: the
bucket's CORS rule lets a page play a sound but not read it. Without it
the wave is a flat line and the player works the same. The player keeps
the signed link it was started with, so the page's polling, which brings
new links, does not stop the sound.

A story's clips go with the story, and the media clean-up spares any
asset a clip names.

### The storybook

A storybook is a picture book made from a finished storyboard, to read
online and, if the creator wants one, to save as a PDF. It is part of the
Script tool (`/studio/script/storybooks`, its own entry in the tool's
menu), because a book only ever begins from a script's storyboard; it has
pages of its own because a book is edited and kept apart from the script.

```
Storyboard, every scene drawn ──▶ createStorybook ──▶ Postgres `storybooks`
                                  (bookFrom)          one JSON value, its pictures, a revision
                                                          │
            editor (saves itself) ◀───────────────────────┤
            reader (/read) ◀──────────────────────────────┤
            PDF (the browser's print window) ◀────────────┘
```

**When one can be made.** Every scene has a finished picture and none is
being drawn again (`unpicturedScenes` in `lib/storybook/rules.ts`). The
button names the scenes that are missing, and the server checks again. A
picture drawn for an earlier direction is allowed, and said.

**A copy, not a view.** The book (`Book` in `lib/storybook/rules.ts`) is
the words and the ids of the pictures as they were when it was made: a
cover and a row of openings, two facing pages each, called a page in the
interface. Editing the script afterwards does not change the book, nor
the other way round, and deleting the script leaves it. For that,
`unused` in `lib/media.ts` spares any picture a book names, when a frame,
a script or a post is deleted and in the hourly clean-up; deleting the
book removes the pictures nothing else uses.

**Layouts for the pages, a free cover.** A page has one of four layouts;
font, size, alignment and colours are the book's, and a page can depart
from them. Nothing on a page is dragged about, so it cannot be broken, and
it holds in any language. Words alone are on the right-hand page, so that
none cross the spine. A book ends with a page that names the passages its
story draws on, if any, with "Powered by WeBuddhist" at its foot: that
line is drawn by `opening.tsx` (`CLOSING` in `rules.ts`), not part of the
words, and goes if the creator removes the page. The cover is a picture to every edge with its
words on it: the title, the line under it and the author each have a
`Place` (`lib/storybook/rules.ts`), where they are, how large, how wide, in
which colour and with how much shadow. They are dragged, or moved with the arrow keys, in
`components/storybook/cover-placer.tsx`, and one move is one step of Undo.
A place is kept as shares of the room left over around the words, so they
never leave the cover, whatever is written. Every size is a share of
the page's width, and words too long for their page shrink to fit
(`components/storybook/fitted-words.tsx`), so one component
(`components/storybook/opening.tsx`) draws the thumbnails, the editor,
the reader and the PDF alike.

**One shape.** Every opening is two pages wide and the cover one, as a
real book's is, all of one height (`BOOK_RATIOS` and `pageRatio` in
`lib/storybook/rules.ts`). A book saved when its cover was as wide as an
opening (before `cover.shape` was kept) has its words fitted to the page
as it is read (`onOnePage`), and is saved that way with its next change.
The shape comes from the story's frames: a wide frame fills both pages exactly, a
square or a tall one fills a single page. A picture always fills its part
of the book to the edges. Where that cuts it, as a wide frame on one page
is cut at the sides, the creator moves the part that shows, and only the
direction that does something is offered (`movable`). The editor and the
reader leave the studio's column and use the whole window, the book as
large as its height allows, with the editor's pages in a row under it.

**Saving.** The editor saves by itself a little after each change, one
save at a time (`components/storybook/autosave.ts`), the whole book with
the revision it began from. A save from an older revision is refused, so
two tabs never overwrite each other unseen.

**A new cover** is drawn by the same agents as a frame, in a run of its
own (`POST /api/storybooks/[bookId]/cover`), in the look of the script and
with its cast's sheets. It
needs the script: once that is deleted the cover is chosen from the
book's own pictures.

**Reading.** The reader turns its pages as paper
(`components/storybook/turning-book.tsx`). Each place of the book is drawn
once, flat, by `opening.tsx`; while a leaf is in the air it is 26 narrow
strips, each a copy of its slice of the two pages, set at its own angle
and darkened by it, with a shadow on the pages below. The book starts and
ends closed, one page wide and in the middle. Its covers turn over the
spine like the pages, but stiff: the first page is on the inside of the
front one, the last on the inside of the back one, and the book moves over
as it opens to two pages. The covers stand out a little around the pages,
in the colours of the cover's picture, blurred. On a phone, where an
opening is one tall sheet, sheets and cover turn over their left edge.
`PageTurner` (`page-turner.ts`) holds where the leaf is, on a spring, so it
can be dragged, caught and sent back at any moment, and pages asked for
meanwhile follow it faster. React draws only when a leaf leaves or lands.
For someone who asked for less motion the pages fade instead. It is CSS,
not WebGL: the bucket's CORS rule lets a page show a picture but not read
it, which a texture needs, and the words stay the browser's own, sharp and
shaped, Tibetan too.

**Read aloud.** A page is read by the story's voice-over as soon as it lies
open (`narrator.ts`), and "Read to me" has the book turn its own pages
until it has closed. The clips are the script's, looked up each time the book is
opened (`readingsOf` in `lib/voice.ts`), so a voice recorded after the book
was made is heard in it; unlike the pictures they are not copied, and go
when the script is deleted, which its dialog says. A page is matched to a
clip by its words (`readingFor` in `lib/storybook/rules.ts`), so pages can
be moved about, and one whose words were changed in the book is silent
until the story has a clip that says them.

**The PDF** is the browser's own (`components/storybook/save-as-pdf.tsx`):
the pages are laid out beside the screen, their fonts and pictures waited
for, and the print window opened. The cover is a page half as wide as the
others, where the browser allows pages of two sizes. No PDF library, and Tibetan is shaped
by the browser as it is on screen. It is for reading and sharing; it has
no bleed, crop marks or print colours, since printing was left out on 17
December 2026. Only its owner can open a book; there is no public link.

### What is checked afterwards

The model is not trusted to cite correctly. `lib/script/citations.ts`
keeps a mark only if the tool returned that passage in this run, and
stores a copy of each cited passage with the script (title, reference,
words, and its ids in the library), so the script reads the same whatever
later happens to the library. The link beside a source is made from those
ids (`readerLink` in `lib/script/rules.ts`) and opens the passage in the
reader on webuddhist.com. The page lists each source with its passage
whole, for the creator to read the script's sense of it against; nothing
on the page judges whether that sense is true. A script that cites nothing says so.

### Sharing

A script is `private` or `public`. Sharing needs at least one tag (lower
case, eight at most); the model proposes them and the creator has the last
word. The directory (`/studio/script/directory`) lists public scripts to
signed-in creators, by tag. Another creator sees the text, its sources,
its tags and the author's name, never the request, and can take a private
copy (`copied_from_id`). Unsharing or deleting takes a script out of the
directory; copies stay.

### Boundaries the lint rules keep

- Only the files directly under `lib/script/agents/` and `lib/script/model.ts` import `ai` and `@ai-sdk/*`. The SDK changes often; its version is pinned exactly in `package.json`.
- Only `lib/library/` calls the library, and only with GET.
- Only `lib/scripts.ts` writes the `scripts` table, only `lib/cast.ts` writes `script_characters`, only `lib/frames.ts` writes `script_frames`, and only `lib/voice.ts` writes `script_audio`; every read and write in the four is scoped to the asking user. `lib/frames.ts` and `lib/voice.ts` do not import `lib/scripts.ts`, which reads the frames and the clips into the script's view.
- Only `lib/storybooks.ts` writes the `storybooks` table, for the asking user alone.
- `lib/script/rules.ts` and `lib/storybook/rules.ts` are the parts the browser may import.

### Changing the model

The model is `SCRIPT_MODEL`, `provider:model` (`openrouter`, whose model
ids carry the maker's name, "google/gemini-3.1-flash-lite", or `google`
directly), read by `lib/script/model.ts`; the default is in that file.
The picture model is `IMAGE_MODEL`, on the same two providers, and the
speech model `SPEECH_MODEL`, on Google only, since OpenRouter has no
Google speech model. Everything is written, drawn and read on the
studio's two keys: OpenRouter's for the words and the pictures, Google's
for the voice. The defaults are the cheap Gemini Flash-Lite models, chosen
on 16 December 2026 over Claude Sonnet for price (about twenty times
less a story) once the agents' structured outputs were known to hold on
them. (For a day in
December 2026 creators could bring a key of their own; it was taken out
because creators are not people who hold API keys, and migration 0007
drops its table.) Tests never call a model: they use the SDK's mocks (the
tests beside each agent in `lib/script/agents/`, a mock picture model for
`draw.ts`, a mock speech model for `voice.ts` answering a WAV made by
`tests/wav.ts`), a stand-in library (`tests/fake-library.ts`) and a
stand-in bucket (`tests/fake-s3.ts`).

## The Library tool

The Library tool is listed in the studio as "Citation suggestions" and lives at `/studio/library`. A
creator asks in their own words and gets passages of the WeBuddhist library to
quote. The library's own search is literal (`lib/library/search.ts`), so the question goes to an agent,
`lib/script/agents/finder.ts`. It sits beside the story agents because
only those files may know the AI SDK. The finder searches with the same
`search_library` tool the story agents use. It then chooses up to eight
passages by id, best first, with a sentence on why each answers the question. An id
the searches did not return is dropped, as a script's citation would be.
When nothing fits, it chooses nothing and says what to ask instead.

`app/api/library/find` streams the run as lines of JSON: the same search
events a script run sends, then `done` with the passages or `failed`. The
page shows them with the Write page's search trace
(`components/library/search-trace.tsx`). Nothing is saved. When the page goes away the search stops.

Each passage can be copied as a citation (`citationText`) or taken to
Write: "Write a story from this" opens
`/studio/script?passage=<text>.<edition>.<segment>,…`. The address names
the passage and carries none of its words (`parsePassageRef` in
`lib/script/rules.ts`). The Write page reads it from the library to show
it (`readPassage`). The brief request sends the reference again, and the
generate route reads the passage once more. A passage the library will not
give opens no script. The story agent starts with the passage on its shelf as `p1`, so it
reaches the brief's sources, and from there the script's, like any passage
the agent found itself. "Try again" on a failed story does not bring the
passage back, because the row does not record which one was chosen.

## The Clipper

The Clipper lives at `/studio/clipper`. A creator brings a long talk, it
is written down, and the moments that stand on their own are proposed as
clips to check and adjust. Why it is built this way, with what was
measured, is in [clipper-research.md](clipper-research.md). A clip is
then made into a video file in the creator's own browser, to download or
to post.

**The AI is never asked for a time.** The transcriber gives every word
its start and end. `sentences` in `lib/clipper/rules.ts` groups the words
into numbered sentences, the selector (`lib/script/agents/clips.ts`)
answers with a first and a last sentence number, a title and a reason,
and code (`checkPicks`, `cutFor`) turns the numbers into times on word
boundaries. A pick that names sentences that do not exist, runs too long
or overlaps a better one is dropped. A talk of up to fifteen minutes is
read in one call; a longer one in ten-minute sections that overlap by a
minute, three at a time, and one more call ranks what the sections
found.

**Bringing a video** (`lib/clipper/bring.ts`, in the browser):

1. The studio is told what is coming and opens a source (`clipper_sources`, status `waiting`).
2. The video starts on its way to the bucket through the ordinary upload, counted against a storage allowance of its own (`media_assets.allowance`).
3. Meanwhile the browser takes the sound out of the file (`lib/clipper/sound.ts`, Mediabunny), sends those few megabytes up, and hands the source over.

So the talk is being written down while the video is still going up. The
job lives outside any page, so moving around the studio does not stop
it; closing the tab does.

**A source's life** is `waiting → listening → choosing → ready`, or
`failed`. `lib/clipper/worker.ts` runs the two steps: listening sends the
stored sound to the transcriber as a stream
(`lib/script/agents/transcribe.ts`) and keeps the words
(`clipper_transcripts`); choosing asks the selector and keeps the clips
(`clipper_clips`). The route that hands a source over answers at once
and the work goes on in `after`. Each step is held under a fifteen-minute
lease on the source's row, so a step whose process died is taken up again
by the ticker (below) or by the next page that asks after the source,
three tries in all. A listening that fails for good fails the source. A
choosing that fails leaves it `ready` with a message: the transcript is
there, and clips can be marked by hand.

**The page** (`components/clipper/source-desk.tsx`) asks after the
source every three seconds while a step is under way, and until the
first clips arrive shows one sheet in place of the desk
(`components/clipper/waiting.tsx`): a drawing of the step under way, a
line saying what is happening, and the three steps. The sheet is the
page's fallback too when the creator has just brought the video
(`goingTo` in `lib/clipper/bring.ts`), so nothing changes place between
pressing the button and the first clips; how far the video itself has
gone up is a line under the title. The desk (the video, what was said
and the clips) then comes once, whole. The drawing's parts are drawn by
`npm run icons` (`scripts/icons/scenes.mjs`) and moved by the
`waiting-scene` rules in `app/globals.css`. The clips are a list of
lines, each saying how it stands, and one of them at a time is open to
be worked on (`components/clipper/clip-card.tsx`); which one is the
page's to know, because the open clip's crop is the one drawn on the
video. A clip's
ends move a sentence at a time (`moveEdge`), a creator's own clip is
marked by pressing its first and last sentence, and "Propose clips
again" replaces only the proposals nobody touched. The player reads the
file the tab still holds when there is one, and the studio's copy
otherwise.

**Making a clip** happens in the browser; the service never encodes.
The open clip (`components/clipper/clip-picture.tsx`) sets its shape and,
for the cropped one, where the window sits (`focus`) and how far it is
widened beyond 9:16 (`spread`, up to the whole width; a widened window is
set on a blurred copy of itself, as the whole picture is), both kept by
`shapeClip`. "Make the
clip" (`components/clipper/clip-maker.tsx`) puts it on a queue that lives outside any page
(`lib/clipper/making.ts`), one clip at a time:

1. `renderPlan` (`lib/clipper/rules.ts`) turns the clip and the picture's size into times, an output size, a crop or a backdrop, captions if it has them, and bitrates.
2. `makeClip` (`lib/clipper/make.ts`, Mediabunny over WebCodecs) cuts and encodes H.264 and AAC into an MP4 held in memory, from the file the tab holds. A tab without the file asks for it again.
3. The file goes up as an ordinary post upload (`POST /api/clipper/clips/<id>/file`, then the same parts and completion as any media).
4. `keepClipFile` ties the asset to the clip, with what it was made from.

**Captions** are the clip's own words written on its picture, when the
creator turns them on (`clipper_clips.captions`). `cuesOf`
(`lib/clipper/captions.ts`) cuts the talk into cues a sentence at a
time, so a cue is the same in every clip and a creator's correction can
be kept by the place of its first word (`caption_edits`, tidied by
`captionClip`). `renderPlan` puts the clip's cues in the plan with where
and how large they are, and `captionWriter` in `lib/clipper/make.ts`
draws the cue of the moment on each frame with the browser's own text
drawing, in the studio's fonts. The page shows the same cues over the
player while a captioned clip plays. Captions are part of what a clip
was made from, so changing them marks its video as of the earlier clip.

"Making" and "sending" are states of the tab, not of the row: the row
goes from `proposed` to `made` and a closed tab leaves nothing stuck. A
clip changed after it was made keeps its earlier file and says so
(`file.current`); making it again discards the earlier file unless a
post uses it. "Download" is a signed link with the clip's title as the
file's name (`presignGet` with `saveAs`). "Post this clip"
(`postClipAction`) opens a draft through the Publish tool's own
functions with the title and the file, so a clip reaches a network the
way any video does.

`lib/clipper/sources.ts` is the only writer of `clipper_sources` and
`clipper_transcripts`, and `lib/clipper/clips.ts` of `clipper_clips`; the
lint rules keep it so. `lib/clipper/rules.ts` is safe to import in the
browser. The ticker runs `runDueSources` on every pass and
`cleanUpSources` hourly: a source still `waiting` after a day is deleted,
and a deleted one is removed a day later.

## Credits

The studio is free, so what the AI makes for a creator is rationed.
`users.credits` is what a creator has left, and `lib/credits.ts` is the
only reader and writer of it, of `credit_events` and of
`credit_requests`. What each thing takes is in `lib/credits/rules.ts`,
which is safe to import in the browser.

**Taken at the start, returned on failure.** Whatever asks something of
the AI calls `charge` in the transaction that opens its row
(`startScript`, `startFrames`, `startClips`, `startSheet`, `startCover`,
`startListening`, `proposeAgain`), or just before the call when there is
no row (the look, a library search). The user's row is locked while the
balance is checked, so two requests at once cannot both slip under it,
and work for several things at once (every scene of a storyboard) is
admitted whole or not at all. A creator who cannot pay gets
`OutOfCredits`, which `withUser` answers as `402` with a message. When a
failure is recorded (`failScript`, `failFrame` and the rest, `giveUp` in
the Clipper), `refund` returns the credits of that row's last spend. A
refund names the spend it returns, and the index on `refund_of` allows
one refund a spend, so a failure recorded twice returns once.

Charging at the end would be simpler, but a creator can start many
things before the first one finishes, and all of them would have been
admitted against the same balance.

**What is not returned** is work that never recorded its failure: the
service restarted under it and it reads as failed only by its age. An
admin adds those back by hand.

**No limit.** `ADMIN_EMAILS` names the admins. An admin, and anyone an
admin has lifted the limit for (`users.credits_unlimited`), is never
refused and never charged; their spends are still written, with `counted`
false. No tool counts what a creator makes by the day: credits are the
only measure, and the spending limits on the providers' keys the only
bound on someone without one.

**Asking for more.** `askForMore` opens a `credit_requests` row with the
creator's reason; a partial unique index allows one that is waiting. An
admin's `decide` closes it with credits, with the limit lifted, or with a
no, and a reply. `grant` and `setUnlimited` are the same without a
request. Every one of them checks `isAdmin` itself, whatever page or
action called it.

**The pages.** `/studio/credits` is the creator's: the balance, the
request, the answers, the prices. `/studio/credits/requests` is the
admins', and `notFound()` for anyone else. The sidebar's rows
(`components/studio/credits-rows.tsx`) read `/api/credits` and read it
again when `creditsChanged()` is said in the tab (`lib/credits/changed.ts`):
after any mutation settles, after a streamed run or search ends, and
after a video is handed over.

## Languages

The interface is in English, Simplified Chinese (`zh-Hans`), Traditional Chinese (`zh-Hant`) and Hindi (`hi`), with [next-intl](https://next-intl.dev). `i18n/locales.ts` is the list; everything else reads it.

**Addresses.** Every page is under `app/[locale]/`, with the root layout there, so the language is part of the address and a page stays static in each language. English has no prefix (`/studio/publish`, as before); the others have one (`/hi/studio/publish`). `/api`, the icons, `robots.ts` and `sitemap.ts` are outside `[locale]` and have one address each.

**Which language a visitor gets** is decided in `proxy.ts`, in this order: the prefix in the address; the `NEXT_LOCALE` cookie, which is set when someone picks a language that is not their browser's (it lasts a year); the browser's `Accept-Language`; English. The browser's languages are read by `localeFromAcceptLanguage` in `i18n/locales.ts`, which matches only languages the studio has. next-intl's own matcher takes the nearest one instead, and the nearest language to Tibetan (`bo`) is Chinese, which is the wrong guess for the people who use this studio; so the proxy hands next-intl a request whose `Accept-Language` is already the answer. The proxy also keeps the sign-in gate, in every language: a signed-out visit to `/hi/studio/...` goes to `/hi/login`.

**Words** are in `messages/<locale>/<part>.json`, one part per area (`common`, `home`, `login`, `legal`, `docs`, `studio`, `library`, `script`, `storybook`, `publish`, `clipper`, `credits`). `messages/index.ts` loads them and lays English under every other language, so a missing translation shows the English words, not a key. Keys are checked against the English files by TypeScript (`global.d.ts`): a key that is not in `messages/en/` does not compile.

- A Server Component, `generateMetadata` or a Server Action reads them with `getTranslations` from `next-intl/server`; a Client Component with `useTranslations`. Server code can read every part. Client Components get only what their layout hands down, so a page does not carry words it never shows: the root layout hands down the public parts and `app/[locale]/studio/layout.tsx` the studio's.
- `Link`, `useRouter`, `usePathname` and `redirect` come from `i18n/navigation.ts`, never from `next/link` or `next/navigation`: they add the language's prefix. A Server Action redirects with `redirectTo` (`i18n/server.ts`).
- A Server Action and a Route Handler have no `[locale]` in their address. `i18n/request.ts` finds their language from the header the proxy sets, then the cookie, then the browser's languages.
- Numbers, dates and lists are written with `useFormatter`/`getFormatter` or `Intl` given the page's language, never a fixed `"en"`. `components/local-time.tsx` writes a moment in the page's language and the reader's own time zone.
- Tests render in English: `tests/setup.ts` stands in for next-intl with the real English files (`tests/messages.ts`), and a missing key fails the test.

**What is not translated.** What a creator or the AI wrote; the names of products and networks; the wording sent to a model (`lib/script/`, `lib/storybook/`), which is why a format's or a style's shown name is looked up by its id and the constant in `lib/` is left alone; most refusals thrown in `lib/` and messages from `/api`, which are still English (where a page can ask first, `lib/` gives the reason as data and the page writes it: `whyNotSource` in `lib/clipper/rules.ts` and `components/clipper/refusals.ts` are the pattern); and the three policies, whose English text is the one that applies.

**The guides** under `content/docs` are translated file by file: `facebook.mdx` is the English page and `facebook.hi.mdx` its Hindi, and a folder's `meta.json` has a `meta.hi.json` with its title (`lib/docs.ts`). A page with no translation is shown in English and says so. A translated heading keeps the English id (`## ... [#connect-it]`) so links to it hold, and a guide names the studio's buttons as that language's messages do. `lib/docs.test.ts` holds each translation to its English page (headings, links, the messages it draws); nothing can tell that a translation has fallen behind the English text, so a change to a guide is a change to four files.

**Keeping the languages together.** `lib/messages.test.ts` fails when a language lacks a line English has, has one English lacks, or asks for different arguments or tags.

**Fonts.** Inter has no Chinese or Devanagari, so `app/globals.css` puts a face for each after it, chosen by the page's `lang`: Noto Sans SC, Noto Sans TC and Noto Sans Devanagari, all through `next/font` and served from the studio itself (Google's font servers are not reliably reachable from mainland China). Devanagari is small and is declared in the root layout. Each Chinese face is about a hundred thousand bytes of `@font-face` rules, so it is its own Client Component (`components/fonts/`) loaded with `ssr: false`: only a page in that language fetches the rules, and the browser then fetches only the slices of the font whose characters are on the page.

**Adding a language:** add it to `i18n/locales.ts` (the list, its own name, and how a browser's language maps to it); copy `messages/en/` to a folder with its code and translate the files; if its script needs a face, add one to the root layout or `components/fonts/` and to `--font-scripts` in `app/globals.css`; add its Open Graph locale in `app/[locale]/layout.tsx`. The proxy, the sitemap, `robots.ts` and the language menu follow the list.

## Under Next.js 16 with Cache Components

- Anything that reads the session, the database, `params` or `searchParams` sits inside `<Suspense>`. The studio's frame and each page's heading are static; the rest streams in.
- `lib/auth.ts` is the one place that says who is calling. The proxy only gates pages under `/studio`, so every Server Action and Route Handler calls `assertUser` or `getCurrentUser` itself.
- Signing in: the sign-in page opens Google or Apple through Firebase in the browser and posts the ID token it gets to `/api/session`. The server swaps it for a Firebase session cookie (`lib/session.ts`), and from then on the cookie is the session. The studio's `users` row is found by Firebase's id, or failing that by verified email (`lib/users.ts`), which is how rows from the Auth0 days stayed with their owners.
- Server Actions answer with `{ ok, message }` when the creator should read why something did not happen; a thrown error reaches the browser with its message removed.
