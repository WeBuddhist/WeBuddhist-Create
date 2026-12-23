# Posting from WeBuddhist Create to WeBuddhist Studio

A proposal for letting a creator send what they publish in WeBuddhist
Create (create.webuddhist.com) to a space in WeBuddhist Studio
(studio.webuddhist.com) as well, alongside the social networks. Nothing
is built yet.

Written on 23 December 2026 from a reading of three codebases as they
stood that day:

- this repository (Create),
- `WeBuddhist/WeBuddhist-Backend`, branch `develop`,
- `WeBuddhist/WeBuddhist-Studio`, branch `develop`.

No request was sent to the Studio backend, so everything below is what
the code says, not what a live server did. The points that need a
check against production are listed under "Questions for the Studio
team".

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
the Google or Apple token. When the token carries no name, the backend
answers 422 and Create sends the exchange again with the name it holds
for the creator.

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

### Choosing a space

- `GET /api/v1/cms/author/groups` lists the spaces the author belongs
  to.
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
WebP, up to 5 MB each by default. Links must start with `https://`.
A post is live as soon as it is created.

**Reels.** A reel's file goes straight to storage, not through the
backend, and the backend then processes it. Create asks for the reel
with `GET /api/v2/posts/{post_id}?view=manage` until its
`processing_status` is `READY` or `FAILED`. Create's worker already
waits on other networks in this way.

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
- A language choice for reels, as a setting on this destination.
- One new setting on the server: the Studio backend's address. No new
  secret is needed, because the creator's own sign-in is the
  credential.

Disconnecting forgets the stored tokens. Posts already sent stay in
the space.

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

## Questions for the Studio team

1. Is Firebase sign-in turned on in production, with the project set
   to `webuddhist-app`?
2. Do the reel routes create reels in production? Production's API
   reference lists them (see "Where the API reference is"), but the
   backend's reels document still marks publishing as planned, and a
   listed route can still answer "Reels are not available yet".
3. Could the refresh token be renewed each time it is used, or be given
   a longer life for this use? That would remove the silent exchange at
   sign-in.
4. Which `X-Application` value should Create send on the v2 routes, if
   any?
5. Should a post record that it came from Create? Nothing in the
   current post or reel carries a source.
6. Are there limits on how often one author may post or upload that
   Create should respect?

## Where the API reference is

Production is `https://api.webuddhist.com`. The reference pages are
under each version, not at the root:

| Version | Swagger | Scalar | OpenAPI file |
| --- | --- | --- | --- |
| v1 | `/api/v1/doc` | `/api/v1/docs` | `/api/v1/openapi.json` |
| v2 | `/api/v2/doc` | `/api/v2/docs` | `/api/v2/openapi.json` |

On 23 December 2026 both OpenAPI files listed every route named in
this document. That shows the routes are deployed; it does not show
that Firebase sign-in is turned on or that a reel can be created.

## Later: storybooks

The Studio team plans to add a schema for storybooks. When it exists,
a storybook made in Create becomes a third kind of post on the same
connection. The sign-in, the stored tokens and the choice of space
stay as they are; only the adapter gains one more path.
