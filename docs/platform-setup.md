# Platform setup

Each network except Bluesky and WeBuddhist Studio needs a developer app
that belongs to the organisation, and most need the platform's review
before people outside the team can use them. This is what to create and
what each review asks for.

Replace `<studio>` with the studio's address (`APP_BASE_URL`). For local
work the address is `http://localhost:3000`; Instagram and Threads accept
only `https` redirect addresses, so testing those two locally needs a
tunnel.

Each app's keys go into the settings named for it in `.env.example`, and
the redirect address to register with the network is
`<studio>/api/connect/<network>/callback`.

## WeBuddhist Studio

No app and no review: the creator's own WeBuddhist sign-in is the
credential, traded at the Studio backend's API for the Studio's own
tokens. One setting, `STUDIO_API_URL`, the address of that API
(`https://api.webuddhist.com`). The Studio and the studio share the
WeBuddhist-app Firebase project, which is what makes the exchange
possible; nothing has to be registered on the Studio's side.
`docs/webuddhist-studio-integration.md` has the routes and the Studio
team's answers.

## Bluesky

Nothing to set up. A creator makes an app password in Bluesky's settings
and pastes it into the studio's Accounts page.

Bluesky only takes video from an account whose email address is confirmed
(Bluesky: Settings, then Account). Text and images need no such thing.

## YouTube (Google)

1. In Google Cloud, in a project that belongs to the organisation: enable **YouTube Data API v3**.
2. Configure the OAuth consent screen (external). Scopes: `youtube.upload` and `youtube.readonly`.
3. Create an OAuth client of type **Web application** with the redirect address above. Its id and secret are the two settings. An API key is not enough: uploading to a channel needs the owner's consent.
4. While the app is in "Testing", add each tester's Google account as a test user. Their connection expires after seven days in this mode.

Before opening it to everyone:

- **Publish the OAuth app and pass Google's verification** (both scopes are "sensitive"). It needs the studio's privacy policy (`/privacy`) and terms (`/terms`), and a short video of the consent screen and the upload.
- **No YouTube API audit is needed for now.** Since December 2026, Google counts uploads (`videos.insert`) as 1 unit each in a separate allowance of 100 uploads a day, and uploads from an unaudited project keep the privacy the creator chose (tested 18 December 2026: a Public upload stayed Public). Ask for more through the audit and quota form (`support.google.com/youtube/contact/yt_api_form`) only if the studio needs more than 100 uploads a day.

## LinkedIn

1. Create an app in the LinkedIn developer portal, linked to the organisation's LinkedIn page.
2. Under Products, add **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**. Both are granted without review.
3. Under Auth, add the redirect address.

No review is needed to post to members' own profiles. Two things to know:

- LinkedIn gives most apps no way to renew a sign-in, so a member connects again about every 60 days. The studio marks the account when that happens.
- Posting to company pages needs LinkedIn's Community Management API, which is a separate application to LinkedIn. The studio does not offer it.

## Meta: Facebook, Instagram, Threads

One Meta developer app carries all three. Facebook and Instagram share the
app's own id and secret; Threads has its own pair.

1. Create the app with the three use cases (Pages, Threads, Instagram) and attach it to the organisation's business portfolio. Instagram's setup does not appear until it is attached.
2. **Facebook Pages**: add Facebook Login for Business. Permissions used: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`. Redirect address under Facebook Login's settings. The settings are the app's own id and secret.
3. **Instagram**: in the use case "Manage messaging & content on Instagram", open **API setup with Unified login**. (Apps made after October 2026 are not offered "API setup with Instagram login", and the studio no longer uses it.) Press **Create new configuration**, then **Use this configuration**; register the redirect address and select it. The setting is the **configuration ID** (`INSTAGRAM_CONFIG_ID`); the id and secret are the app's own, already set for Facebook. The studio needs `instagram_basic` and `instagram_content_publish` from the configuration. If a sign-in comes back with no account, edit the same configuration under **Facebook Login for Business, Configurations** and add `business_management`.
4. **Threads**: add the "Access the Threads API" use case. Permissions: `threads_basic`, `threads_content_publish`. The settings are the **Threads app id and secret**.
5. While the app is unpublished, add each tester under App roles (and, for Threads, as a Threads tester, which they accept in their own account's settings).

Notes for creators:

- Instagram accounts must be professional (Business or Creator). The creator signs in with Instagram or Facebook, picks a Meta business portfolio (Meta's screen offers to create one) and then the account. The account need not be in that portfolio beforehand: Meta shares it with the portfolio during the sign-in. No Facebook Page is needed.
- Facebook posts go to Pages, never to personal profiles. The sign-in asks which Pages to share.

Before opening it to everyone, Meta asks for:

- **Business verification** of the organisation. This is the slowest step and needs nothing from the studio, so start it first.
- **App review** for each permission above, with advanced access. Each request needs a screen recording of the studio using that permission end to end (connect the account, write a post, publish it, show it on the network), and at least one real API call made with the permission in the 30 days before.
- The studio's privacy policy address (`/privacy`), and a data deletion address or instructions (`/data-deletion`).

If Meta asks for a further permission for Facebook video (`publish_video`
has been required at times), set `FACEBOOK_EXTRA_SCOPES=publish_video`
rather than changing code.

## A review checklist

For any of the reviews, the reviewer will want to:

1. Sign in to the studio. Give them a test login, or record the video instead.
2. Connect an account on the network under review, at **Publish, Accounts**.
3. Write a post in the composer, choose that account, and publish it.
4. See the post on the network. The post's page in the studio links to it.
5. Disconnect the account, to show the studio forgets the sign-in.
