# Posting from WeBuddhist Create to WeBuddhist Studio

A proposal for letting a creator send what they publish in WeBuddhist
Create (create.webuddhist.com) to a space in WeBuddhist Studio
(studio.webuddhist.com) as well, alongside the social networks. Nothing
is built yet.

The Studio team answered on 24 December 2026 and agreed to the
approach. Their answers are folded into the sections below and
collected under "What the Studio team said". What still needs a live
test is under "Before building".

Written on 23 December 2026 from a reading of three codebases as they
stood that day:

- this repository (Create),
- `WeBuddhist/WeBuddhist-Backend`, branch `develop`,
- `WeBuddhist/WeBuddhist-Studio`, branch `develop`.

Create sent no request to the Studio backend. The Studio team checked
the claims below against the same branch and made three harmless
requests to production: two reads and one sign-in attempt with a fake
token. So everything below is what the code says, confirmed by the
people who wrote it, and not yet what a live server did for Create.

Two words used throughout: **Create** is this product and **Studio** is
the other one. A **space** is what the Studio's code and routes still
call a group.

## What the creator would see

1. In Publish, on the accounts page, a WeBuddhist Studio card sits
   above the social networks.
2. The creator clicks Connect and confirms with Google or Apple, the
   same sign-in they use for Create.
3. Create lists the spaces where they are allowed to post, and they
   choose one or more. Each becomes a destination in the composer,
   next to Instagram, YouTube and the rest.
4. A post sent to that destination appears in the space, now or at the
   time it was scheduled for.

A creator with no space is sent to the Studio to create one or to ask
to join one, and Create looks again when they come back.

## Why the shared sign-in is enough

Both products are web apps in the same Firebase project,
`WeBuddhist-app`. That is the condition the Studio backend sets: it
accepts a Firebase ID token only for the project it is configured
with, and both apps' tokens are issued for that project.

The backend then finds the person by what the token proves. For Google
and Apple that is the verified email. A creator who signs in to Create
with the same email is therefore the same author in the Studio, with
the same spaces and the same roles. There is no second account and no
linking step.

## Why the token cannot be reused as it is

- Create does not keep the Firebase token. At sign-in it is swapped
  for a 14-day session cookie, and the browser holds nothing after
  that.
- A Firebase ID token lasts one hour.
- The Studio backend's exchange route refuses a sign-in older than 10
  minutes (`FIREBASE_TOKEN_MAX_AGE_SECONDS`, 600 by default).
- Scheduled posts go out from Create's worker, where there is no
  browser and no Firebase token at all.

So Create needs a credential of its own that outlives the sign-in. The
Studio backend already issues one.

## The proposal

Trade a fresh Firebase sign-in for the Studio backend's own tokens,
once, and store those as a connected account. This is the same thing
the Studio's own front end does when an author signs in.

### Connecting

1. The creator clicks Connect and completes the Google or Apple popup.
   This gives Create's server a Firebase ID token that is seconds old.
2. Create's server sends it to
   `POST /api/v1/cms/auth/firebase/exchange` as `firebase_token`.
3. The reply carries `author_id`, and under `auth` an access token and
   a refresh token. With the backend's defaults the access token lasts
   2 days and the refresh token 30 days.
4. Create stores both encrypted in `connected_accounts`, in the columns
   every other network already uses.

The exchange also activates the author if this is their first time in
the Studio, and accepts any pending invites to their email. A person
the backend has never seen gets an account created from the name in
the Google or Apple token. The backend needs a first name and a last
name, so a token with no name or a one-word name gets a 422. Create
then sends the exchange again with the name it holds for the creator,
split in two; a creator whose name in Create is one word is asked to
complete it before connecting.

Two more things the reply can carry:

- A suspended author gets a 200 whose `auth` is null. Create treats
  that as a failed connection and stores nothing.
- The 10 minutes count from the moment the creator signed in, not from
  when the token was issued. A token refreshed from an old Firebase
  session does not pass. The token from the popup the creator has just
  completed is always fresh, so Create uses that one and never a
  refreshed one.

### Staying connected

`POST /api/v1/cms/auth/refresh-token` returns a new access token and
nothing else. The refresh token is not renewed, so on its own the
connection would end 30 days after it was made.

Create's session lasts 14 days, so an active creator signs in at least
that often, and each sign-in passes a fresh Firebase token through
Create's server. Create repeats the exchange silently at that moment
and replaces the stored tokens. An active creator never has to
reconnect. One who stays away for more than 30 days is asked to
connect again, as happens with any network whose sign-in lapses.

The Studio team confirmed the refresh token is not renewed and asked
Create to keep this silent exchange for the first version, since it
needs no change on their side. If the exchange fails at sign-in,
Create keeps the stored tokens and lets the sign-in continue; the
connection ends only when the stored refresh token expires.

### Choosing a space

- `GET /api/v1/cms/author/groups` lists the spaces the author belongs
  to, 20 at a time by default and 100 at most, with `skip` and
  `limit`. Create pages through the whole list.
- `GET /api/v1/users/me/permission/{group_id}` says, for one space,
  the role and whether `can_create_content` is true. It is true for
  the roles OWNER, ADMIN and AUTHOR.

Create offers only the spaces where the creator can post. Each chosen
space is stored as its own destination under the one sign-in, which is
how Facebook Pages are handled in Create today.

Creating a space and asking to join one stay in the Studio for now.
Both have routes that Create could call later.

### Publishing

The Studio has two kinds of post, and which one Create sends depends
on what the creator attached.

| The creator attached | It becomes | Routes, in order |
| --- | --- | --- |
| Text alone, or text with images | A post | `POST /api/v1/cms/media/upload` for each image, then `POST /api/v1/cms/author/groups/{group_id}/posts` |
| One video | A reel | `POST /api/v2/media/uploads/reels`, the file sent to the address it returns, `PUT /api/v2/media/uploads/{upload_id}/completion`, then `POST /api/v2/posts` with `format: "REEL"` |

**Posts.** A post takes a caption, up to 10 media items and a list of
links, and needs at least one of the three. Images are JPG, PNG or
WebP, up to 5 MB each by default. Each image's upload reply carries a
`key`, which goes in the post as that item's `media_key`. Links must
start with `https://`. A post is live as soon as it is created, and
the space's members are notified at once.

Create does not send `published_at`. The route accepts one, but a
future date does not hold the post back, so scheduling stays in
Create's worker as it does for every other network.

Creating a post is not safe to repeat blindly. When a request times
out, Create lists the space's recent posts and looks for the one it
sent before trying again, or members see the post twice. Retries stay
modest for the same reason: each new post notifies the space.

**Reels.** A reel's file goes straight to storage, not through the
backend. The upload route returns an address and a set of `fields` for
the file; Create sends a form POST to that address with every field,
then the file last, and no Studio token. An upload belongs to one
space and one reel, so a video sent to three spaces is uploaded three
times.

The backend then processes the file. Create asks for the reel with
`GET /api/v2/posts/{post_id}?view=manage` until its
`processing_status` is `READY` or `FAILED`. Create's worker already
waits on other networks in this way. Shape, length, frame rate and
codec are checked only after the upload, and a bad file ends as
`FAILED` with a reason, which is why the composer checks first. Create
allows well over 15 minutes: if the Studio's worker has not finished
by then, the backend publishes the original file as it is.

Create sends no `X-Application` header on the v2 routes. A missing
header means WeBuddhist, and an unknown value is refused with a 400.

What a reel accepts:

| | Limit |
| --- | --- |
| Shape | Vertical only |
| Length | 3 seconds to 3 minutes |
| Size | Up to 300 MB |
| File | MP4 or MOV, H.264 or HEVC video with AAC sound, 23 to 60 frames a second |
| Caption | Up to 2,200 characters |
| Language | Required, as a code such as `EN` or `BO` |

A horizontal video, or one longer than 3 minutes, has nowhere to go in
the Studio today. The composer would refuse it for this destination
and say why, as it does when a network's limits are broken. Clips made
in Create's Clipper are vertical and short, so they fit.

### What changes in Create

- One new network in the publisher: a rules file with the limits
  above, and an adapter that connects, refreshes, publishes and checks
  on a reel. The publisher is built so that a network is those two
  files and one line in each registry.
- The connect step is new in kind. The other networks send the creator
  to the network's own sign-in page; this one reuses Create's sign-in
  popup and ends on a list of spaces.
- The sign-in route repeats the exchange for a creator who has the
  Studio connected.
- No retry rule of its own after all: Create's worker already treats a
  post-making request that breaks off as an unknown outcome and never
  repeats it by itself (the post is marked uncertain for a person to
  look at), which is what keeps a space from seeing a post twice.
- A language choice for reels, as a setting on this destination.
- One new setting on the server: the Studio backend's address. No new
  secret is needed, because the creator's own sign-in is the
  credential.

Disconnecting deletes the stored tokens. The Studio does not cancel
them on its side, so they stay valid until they expire and Create must
keep no copy. Posts already sent stay in the space.

## What this does not cover

- **Phone-only Studio accounts.** The Studio also lets an author sign
  in by phone. Create offers Google and Apple only, so an account with
  a phone number and no email cannot be matched from Create.
- **A different email in each product.** A creator who uses one email
  in Create and another in the Studio is two people to the backend.
  Apple's "Hide My Email" can cause this without the creator noticing.
- **Editing and deleting.** The routes exist for both. The first
  version would send posts only.
- **Likes and comments** on what was sent are not read back.

## An alternative that was set aside

Create's server holds a service account key for the Firebase project.
It could use that key to make a Firebase token for any creator at any
time, with no popup and no 30-day limit.

This is not proposed, for two reasons:

- It would let Create's server act as any WeBuddhist user, in the
  Studio and in the mobile apps, not only as the creator who asked.
- The exchange route refuses tokens made this way. The backend's other
  path, a Firebase token used directly on each request, may accept
  them, but that was not tested.

## What the Studio team said

The questions this document asked on 23 December, with the answers
received on 24 December 2026. Answers 3 and 5 were marked by the
person replying as their own suggestion rather than a team decision.

1. **Is Firebase sign-in turned on in production, with the project set
   to `webuddhist-app`?** Yes. The exchange route is live and verifying
   tokens, and the production Studio signs in through that project. A
   real token from Create is still worth testing first.
2. **Do the reel routes create reels in production?** The code is
   there, the backend's reels document was out of date, and the "Reels
   are not available yet" answer no longer exists. But production's
   public reels feed is empty, so no reel has been published there yet.
3. **Could the refresh token be renewed or live longer?** Not today. It
   lasts 30 days and is not renewed on use. Keep the silent exchange
   for the first version; renewal can be looked at later if it causes
   trouble.
4. **Which `X-Application` value?** None. Leave the header out, which
   means WeBuddhist. An unknown value is refused with a 400.
5. **Should a post record that it came from Create?** There is no field
   for it. They think one would be useful, but it need not hold up the
   first version.
6. **Are there posting limits?** No rate limit on posts or uploads.
   Keep retries modest, because each new post can notify the space's
   members.

## Before building

- **One live test in production.** Connect one test author, then send
  one text post, one image post and one vertical video to a test
  space. That settles what neither side can confirm from the code: the
  exchange with a real Create token, and a reel published end to end.
- **A gap in the Studio's refresh route.** The v1 refresh-token route
  does not check that it was given a refresh token, so from the code a
  2-day access token could be used to mint new access tokens for as
  long as someone holds it. The v2 route does check. The Studio team
  flagged this themselves, untested live, and mean to fix it before
  Create stores these tokens. Nothing in Create's design changes
  because of it: both tokens are stored encrypted on the server only,
  never sent to the browser, and deleted on disconnect.

## Where the API reference is

Production is `https://api.webuddhist.com`. The reference pages are
under each version, not at the root:

| Version | Swagger | Scalar | OpenAPI file |
| --- | --- | --- | --- |
| v1 | `/api/v1/doc` | `/api/v1/docs` | `/api/v1/openapi.json` |
| v2 | `/api/v2/doc` | `/api/v2/docs` | `/api/v2/openapi.json` |

On 23 December 2026 both OpenAPI files listed every route named in
this document. The Studio team confirmed the next day that Firebase
sign-in is on in production; whether a reel can be published there is
still to be shown by the live test under "Before building".

## What changed after the first live test

Built as proposed, connecting asked the creator to confirm their sign-in
in a second popup. On 24 December 2026 that was removed: the exchange is
made at every sign-in to Create, with the token the sign-in itself
brings, and the Studio's tokens are kept in a sealed cookie for the
length of the session. Every space the creator may post in is connected
by itself, at sign-in and again whenever the Accounts page is opened; a
space they disconnect stays disconnected until they connect it again from
the card. Two things follow:

- The exchange at sign-in sends no name, so it never creates a Studio
  account. Someone the Studio does not know sees a Connect button, and
  the popup behind it is the one place an account is made for them.
- Spaces are joined by invitation. Someone who is an author in none
  sees that said on the card, with a link to the Studio, and the space
  is listed once an admin has added them. Nothing in Create asks to
  join a space: the Studio's join and join-request routes add a reader
  to a space's audience, not an author to its team.

## Later: storybooks

The Studio team plans to add a schema for storybooks. When it exists,
a storybook made in Create becomes a third kind of post on the same
connection. The sign-in, the stored tokens and the choice of space
stay as they are; only the adapter gains one more path.
