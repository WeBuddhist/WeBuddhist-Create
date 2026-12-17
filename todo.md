# To do

Updated 14 December 2026.

## Meta: App Review for Facebook, Instagram and Threads

The request was **submitted on 14 December 2026** and reads "Review in
progress". Meta says most are reviewed within 20 days, so a result is
due by about 3 January 2027. Until then the Meta app `WeBuddhist Create`
(attached to the verified portfolio `dharmadutaservicesllp.tech`) stays
**Unpublished**, and only people with a role on the app can connect. A
submission cannot be edited or cancelled while it is in review. Do not
press **Publish** in Meta's dashboard before Meta approves.

Waiting for Meta:

- [ ] **Leave the reviewer's path as it is** until the result is in. The
      reviewer follows `docs/meta-app-review.md` word for word: `/login`
      with "Continue with Google", `/studio/publish/accounts` with
      "Connect Facebook", "Connect Instagram", "Connect Threads" and
      "Disconnect", `/studio/publish` with "Publish to" and "Publish
      now". Do not deploy a change to those pages or labels.
- [ ] **Watch the reviewer's Gmail inbox.** If Google sends a "was this
      you?" message when the reviewer signs in from another country,
      confirm it, or the reviewer stays locked out.
- [ ] **Watch Alert Inbox** in Meta's dashboard and the email of the
      developer account, for the result or a question from the reviewer.
- [ ] **Check the Dashboard's Tech Provider card.** On 14 December it
      read "Become a Tech Provider to submit to app review and request
      access to user data and data from other businesses". The request
      went in all the same. If the card is still there, it is a statement
      in the organisation's name, so tell the lead before acting on it.

When Meta answers:

- [ ] **If approved, press Publish** on the Meta app, then connect from
      an account that has no role on the app to see that it is open.
- [ ] **If rejected**, read the reason against the texts in
      `docs/meta-app-review.md`. A reviewer who could not sign in to the
      studio is the first thing to suspect: Google may have asked the
      reviewer to verify the test account.
- [ ] Afterwards: connect the real WeBuddhist Page and @webuddhist_ with
      the social media manager, and try an Instagram connect from someone
      who has no Meta business portfolio (Meta's screen offers to create
      one; not yet seen).

Done:

- [x] **Testing** read complete for all three use cases on 14 December
      (the test calls were made on 10 and 11 December).
- [x] **The reviewer's Google account** was made on 14 December: a new
      Gmail address used for nothing else, 2-Step Verification off, "Skip
      password when possible" off, no recovery phone or email, no
      passkey. Its email and password are in Meta's form and are kept out
      of this repository on purpose.
- [x] **Three screen videos**, one per network, were recorded and
      uploaded on 14 December, the same video for every permission of its
      network.
- [x] **Advanced access requested** on 14 December for
      `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`,
      `business_management`, `instagram_basic`,
      `instagram_content_publish`, `threads_basic`,
      `threads_content_publish` and `public_profile` (Meta adds it by
      itself), each with its written explanation. The explanations, the
      reviewer instructions and the answers to the last page of the form
      are in `docs/meta-app-review.md`.

## Script tool: on the branch `script-tool`, not merged

Built and tested against stand-ins (a mock model, a stand-in library),
and the library search against the real API. It has never written a
script with a real model, and nobody has seen its pages signed in. How it
works: `docs/architecture.md`, "The Script tool"; how to run it:
`docs/operations.md`, "The Script tool".

- [x] **A key for the model.** `OPENROUTER_API_KEY` is in `.env.local`
      (16 December; the writer and the pictures both go through it, on
      Gemini Flash-Lite). Set a spending limit on the key in OpenRouter's
      settings, and put the key on Render too.
- [ ] **`LIBRARY_API_KEY` in `.env.local`**, and ask the library's team
      whether they can issue a read-only key: the one in use is accepted
      by the API's write routes too.
- [ ] **Run migrations 0007 to 0012** (`npm run db:migrate`). 0007
      drops the `model_keys` table and `users.script_model`, which 0006
      added on 15 December for the own-key feature that was taken out
      the same day. 0008 adds `briefed` to the script status, and the
      columns `brief`, `review` and `revised_from_id` to `scripts`, for
      the story's stages. 0009 adds the look to `scripts` (`style`,
      `palette`, `format`, `look_approved_at`) and the `script_characters`
      table for the cast and its sheets. 0010 adds the `script_frames`
      table for the storyboard. 0011 adds `audio` to the media kinds,
      `voice` to `scripts` and the `script_audio` table for the
      voice-over. 0012 drops `review` from `scripts`, with any review
      saved there: the reviewer was taken out on 16 December. Nothing on
      `main` reads any of it.
- [ ] **Run migration 0013** (`npm run db:migrate`), before the
      storybook code is used anywhere: it adds the `storybooks` table,
      which a script's page and every deletion of a file now read.
- [ ] **Try the storybook**, on a story with every scene drawn: Turn into
      a storybook; change the title, drag it to another place on the
      cover, change the font and a page's words, and reload to see them
      kept; Draw a new cover and choose it; Read, full screen; Save as PDF
      in Chrome and in Safari, and open the file; delete the script and
      see the book keep its pictures.
- [ ] **Try reading a storybook** on a real phone and in Safari: drag a
      page slowly, let go halfway, flick it; turn several quickly; Read to
      me from the cover to the end; the voice off; full screen. Only
      Chrome has been tried, with stand-in pictures.
- [ ] **`GOOGLE_GENERATIVE_AI_API_KEY` in `.env.local`** for the
      voice-over (a Gemini API key from Google AI Studio; OpenRouter has
      no Google speech model), with a spending limit in Google's console.
      Storage (`AWS_*`) must be set too: a sheet, a frame or a clip is a
      file in the bucket.
- [ ] **Try it signed in**, on the branch: ask for a story at 2 minutes;
      a plan with six beats should come first; edit a beat; Write the
      script; does the script follow the beats in order, and is the word
      count near the target; press Revise under it, say what should
      change and Revise the script, then check both scripts are under My scripts and link to
      each other; Try another story from the same request; leave a
      planned story and come back to it from My scripts ("Planned, not
      written", then "Go on with this story"). Then as before: open each
      source link and read a passage against the script's sense of it
      (it should read as a story told, not a text quoted); does every
      scene have a Visual and an Audio line, and only some a Text line;
      does Scenes show a start and an end for each; a request in Hindi
      or Tibetan; edit and save; share with tags, open the directory
      from a second account (the plan shows), and
      use the script as a starting point there; stop sharing; delete.
- [ ] **Try the look**, on a finished script: the page is four tabs
      (Story, Script, Characters, Storyboard); Propose the look; are the style and
      palette words a painter would use, and is every character of the
      script in the cast with placed features; edit a member and the
      shape; Approve the look; Draw the sheet for one character and
      watch it arrive (the page polls); Draw again and see the earlier
      sheet kept under it; Remove a member; Reopen is refused once a
      sheet is drawn; on a phone the columns stack; delete the story and
      check the bucket is rid of its sheets.
- [ ] **Try the storyboard**, with the sheets drawn: Draw the frame for
      one scene and watch it arrive; does the character look as its
      sheet has it, and is the frame in the story's shape; open the
      prompt it was drawn from; Draw all scenes and watch them arrive one
      by one (the column says Drawing, then Drawn); edit a scene's Visual
      line and see its frame marked as drawn for an earlier direction,
      then Redraw; remove a paragraph and see the frames after it marked
      too; Copy, then Storyboard, and paste it into a spreadsheet, and open
      a picture link; Remove a frame; delete the story and check the
      bucket is rid of its frames. Watch the Google console for the cost
      of a full storyboard.
- [ ] **Try the voice-over**, on a finished script, in the Storyboard
      tab: open Voice and choose one;
      Record the scene for one scene and play it: does it read as a
      storyteller, in the script's language, without the directions or
      the marks; is the length shown the clip's; Record all scenes and
      watch the cards go from Being recorded to Recorded; do the times
      on the storyboard's cards change to the recordings' (the line
      under the cards says "as recorded"); edit a scene's words and
      see its clip marked as recorded for earlier words, and the times
      go back to the word count, then Record the new words; Save the
      sound and play the file; change the voice and Record again, and
      see both clips kept with their voices; Copy, then Storyboard,
      and open a clip link; a Tibetan script gets times once recorded;
      Remove a clip; delete the story and check the bucket is rid of its
      clips. Watch the Google console for the cost of a full voice-over.
- [ ] **Close the tab mid-run** and open My scripts a minute later: the
      script should be there, finished.
- [ ] **Before merging**: Render's Node version is 22 or later; set the
      three settings on Render; set `legal.updated` in `lib/site.ts` to
      the day it merges (the privacy, terms and data deletion pages
      changed); have whoever answers for the terms read the new
      paragraphs about AI and sharing.
- [ ] **Merge after Meta has answered** (about 3 January 2027), not
      before: `main` deploys, and the reviewer is using the live site.
- [ ] After the first deploy: write a script on the live site and watch
      that the text arrives as it is written, not all at once at the end.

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
