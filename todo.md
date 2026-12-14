# To do

Updated 14 December 2026.

## Meta: App Review for Facebook, Instagram and Threads

All three connect and publish from create.webuddhist.com as of
10 December 2026 (tested with a test Page, a personal Instagram account and
a personal Threads account). The Meta app `WeBuddhist Create` is attached
to the verified portfolio `dharmadutaservicesllp.tech` and is still
**Unpublished**, so only people with a role on the app can connect. App
Review is what opens it to everyone. Do not press **Publish** in Meta's
dashboard before the review request is ready.

- [x] **Check Testing.** On 11 December `pages_manage_posts`,
      `instagram_basic` and `instagram_content_publish` read **Completed**,
      with `pages_read_engagement` and Threads. Each test counts for 30
      days, so the request has to go in before about 9 January 2027 or the
      calls must be made again.
- [x] **Check `business_management` reads Completed.** On 14 December
      all three use cases read **Testing complete** in **Testing**. Its
      test call was made on 11 December in the Graph API Explorer
      (`GET me/businesses`); if the 30 days run out, make the same call
      again.
- [ ] **Make the reviewer's Google account**: a new Gmail address used for
      nothing else, 2-step verification off, signed in to
      create.webuddhist.com once. Meta rejects the whole request if its
      reviewer cannot get into the studio.
- [ ] **Record three screen videos**, one per network, Facebook set to
      English: sign in to the studio, disconnect and reconnect the network
      (so Meta's permission screen is on camera), publish a post, open it on
      the network. One video serves every permission of its network. Meta
      asks for 1080p, no sound, and short text captions saying what each
      step shows.
- [ ] **Become a Tech Provider.** On 14 December the **Dashboard** showed
      a card: "Become a Tech Provider to submit to app review and request
      access to user data and data from other businesses". The studio
      fits, because creators connect Pages and Instagram accounts that
      belong to them, not to the organisation. Meta retired the separate
      "Access verification" form in October 2026; business verification,
      already done, is what remains. It is a statement in the
      organisation's name, so tell the lead.
- [ ] **Request advanced access** for eight permissions and
      `public_profile` (Meta adds it by itself), each with its
      written explanation and its network's video. The explanations and
      the reviewer instructions are in `docs/meta-app-review.md`:
      `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`,
      `instagram_basic`, `instagram_content_publish`, `threads_basic`,
      `threads_content_publish`, `business_management`. A draft exists
      since 14 December under **Review, App Review** (the menu item
      appeared that day; permissions are added from **Use cases,
      Customise**, **Actions**, **Add to app review**). Meta's notice
      there: every submission now reviews the whole app, icon, name,
      privacy and data deletion addresses included, and a submission
      cannot be edited or cancelled once it is in review. So do not
      submit before the account and the videos exist.
- [ ] **Submit**, then **Publish** the app once Meta approves.
- [ ] Afterwards: connect the real WeBuddhist Page and @webuddhist_ with
      the social media manager, and try an Instagram connect from someone
      who has no Meta business portfolio (Meta's screen offers to create
      one; not yet seen).

## YouTube: reply to Google, then the quota audit

Google's OAuth verification for WeBuddhist Create was submitted on
10 December 2026 (project `buddhist-creators-studio`, scopes
`youtube.upload` and `youtube.readonly`, demo video
https://youtu.be/xHE22pAOIsM). Until it passes, only webuddhist.com
accounts can connect YouTube; everyone else sees "This app is blocked".
Do not change the publishing status, user type, scopes or branding while
the review is open.

On 11 December 2026 the reviewers wrote back with two things to fix
before they continue: delete a channel's data when its owner removes
access at Google (Developer Policies III.D.2.3), and state the 30-day
refresh and 7-day deletion limits in the privacy policy (III.E.4.c and
III.E.4.g). Both are written (`lib/publish/recheck.ts`, the privacy,
terms and data deletion pages).

- [ ] **Deploy it.** Push to `main`; the deploy adds
      `social_accounts.checked_at`. Then check the logs an hour or two
      later for `[publish] checked N accounts with their network`.
- [ ] **Confirm the Google app is "In production"**, not "Testing"
      (Google Cloud, **Google Auth Platform, Audience**). In Testing every
      sign-in ends after seven days, and the studio now disconnects a
      channel whose sign-in has ended, YouTube-only drafts included.
- [ ] **Try it once**: connect a channel, then remove WeBuddhist Create at
      security.google.com/settings/security/permissions. The channel
      should leave the Accounts page within about a day (a channel is
      checked 24 hours after it was connected or last checked), or within
      the hour if a post is sent to it meanwhile.
- [ ] **Reply to Google's email** once create.webuddhist.com/privacy shows
      the new text, saying what changed (ask Claude for the reply).
- [ ] After the verification passes: **YouTube API quota extension /
      compliance audit** (`support.google.com/youtube/contact/yt_api_form`).
      Default quota allows about six uploads a day for the whole studio.
