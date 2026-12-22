# Clipper tool: what was read, what was measured, and what is decided

Research for the Clipper, the studio's fourth tool: short clips cut from
a long talk. Nothing is built yet. Read this before writing anything
under `lib/clipper/`, choosing a transcriber, or deciding where clips are
encoded.

It was written in three sittings:

- **21 December 2026**, the research and the plan. Everything in "What
  was read" comes from the products' own pages and the source of four
  open-source clippers, as they stood that day. Prices and model names
  are theirs; none was measured.
- **22 December 2026**, a review of the plan that proposed two changes
  ("The changes of 22 December").
- **22 December 2026**, the first measurements, made from a laptop
  against Google's API with the studio's own key ("What was measured").
  They used a 17-second sample of synthetic English speech, so they say
  how the service behaves and nothing about how well it hears a real
  talk, a long one, or another language.

The trial that is still owed is listed at the end.

## What the tool is to do

Settled on 21 December 2026:

| Question | Decision |
| --- | --- |
| Languages | Many: English, Hindi, Chinese, Tibetan, and talks that switch |
| Tibetan | Tried on real talks first, promised afterwards. A Monlam AI key can be had for the trial |
| Interpreted talks (teacher, then translator) | They happen; not in the first version |
| Source | An uploaded file only. Nothing is taken from YouTube |
| Source size | About an hour; up to 4 GB (uploads stop at 1 GB today) |
| Source storage | Kept until the creator deletes it, in an allowance of its own (20 GB), apart from the 5 GB for posts |
| Who decides | The AI proposes about ten clips; nothing is cut until the creator approves |
| Clip length | 30 to 90 seconds by default; up to 3 minutes when asked |
| Steering | One optional note ("the parts about patience"); the same video can be proposed again |
| Shape | Upright 9:16 first (cropped, the whole picture over a blurred copy, or left wide), captions next, a crop that follows the speaker later |
| Hand-off | "Post this clip" opens a draft in Publish with the clip attached; it can also be downloaded |
| Transcriber | Gemini's, on the Google key the voice-over uses |
| Hosting | The studio stays on Render's $7 plan (512 MB). Encoding cannot run inside it |
| Naming | The Clipper makes "clips". The Script tool's voice-over wording becomes "recording" |

## What was read

### How clips are chosen

- Every documented clipper for talking video reads the transcript.
  OpusClip's basic mode "relies solely on the transcript"
  ([opus.pro](https://www.opus.pro/clipanything)); Klap "reads the full
  transcript" ([klap.app](https://klap.app/tools/ai-clip-generator));
  Submagic "reads the transcript"
  ([submagic.co](https://www.submagic.co/features/magic-clips)). Analysis
  frame by frame (OpusClip ClipAnything) is sold for video with little or
  no speech. None publishes its method; these are the vendors' words.
- Open source, from the code:
  [ClipsAI](https://github.com/ClipsAI/clipsai) (transcript, topic
  boundaries, no AI ranking);
  [FunClip](https://github.com/modelscope/FunClip) and
  [AI-Youtube-Shorts-Generator](https://github.com/SamurAIGPT/AI-Youtube-Shorts-Generator)
  (transcript to an LLM that answers with times);
  [openshorts](https://github.com/mutonby/openshorts) (a transcript with
  a time for every word, overlapping 90-second windows scored cheaply,
  then a detail pass, then code that moves each cut to a word's edge).
- Google's guidance for long video is transcript first: "request
  `transcript` first to find timestamps at low cost"
  ([Gemini video understanding](https://aistudio.google.com/docs/video-understanding)).
- Sending the whole video to a video model costs about as much as
  transcribing it (roughly 11 US cents an hour on Flash-Lite, by the
  researcher's arithmetic), gives times to the second with no stated
  accuracy, and leaves no word-timed transcript for captions. openshorts
  tried it and moved away: answers varied from run to run.
- Models are poor at exact times
  ([NumPro, CVPR 2025](https://arxiv.org/abs/2411.10332)). A single pass
  over a long transcript bunches its picks near the start (one
  repository's note; thin evidence).
- For later: YouTube Analytics gives a channel's owner an
  audience-retention curve of 100 points a video
  ([channel reports](https://developers.google.com/youtube/analytics/channel_reports)),
  enough to rank stretches, not to place cuts. "Most replayed" is in no
  official API.
- No independent benchmark compares these approaches on talks. Every
  "virality score" is a vendor's claim.

### Transcription

| Service | A time for every word | An hour of audio | Notes |
| --- | --- | --- | --- |
| Gemini Transcribe 1 | Yes | about $0.19 | Up to 8 hours in a request; code-switching; custom vocabulary; speakers labelled only under 15 minutes ([model page](https://aistudio.google.com/docs/models/gemini-transcribe-1)) |
| ElevenLabs Scribe v3 | Yes | $0.20 | Speakers on whole talks; reads a signed S3 link ([docs](https://elevenlabs.io/docs/overview/capabilities/speech-to-text)). The fallback |
| AssemblyAI Universal-2 | Yes | $0.15 | Lists Tibetan, with no quality figure ([languages](https://www.assemblyai.com/docs/pre-recorded-audio/supported-languages)) |
| Groq Whisper large-v3 | Yes | $0.11 | 25 MB a file (100 MB by link); Whisper lists Tibetan, no quality figure ([docs](https://console.groq.com/docs/speech-to-text)) |
| OpenAI | whisper-1 only | $0.36 | 25 MB a file; read as shutting down on 26 February 2027 ([deprecations](https://developers.openai.com/api/docs/deprecations)) |
| Deepgram Nova-3 | Yes | $0.26 | No Tibetan |

No service publishes a quality figure for Tibetan with word times.
Community models report 7 to 12% character error on read Lhasa speech;
one paper measured Meta's Omnilingual model at 66 to 77% word error on
Tibetan dialects ([arXiv](https://arxiv.org/html/2604.11110v1)). MonlamAI
publishes a benchmark with a "Tibetan Teachings" split
([dataset](https://huggingface.co/datasets/MonlamAI/tibetan-voice-benchmark)).
Hence the trial.

### Cutting and encoding

- ffmpeg can cut a clip from a signed S3 link without downloading the
  file: a 30-second cut from a 372 MB file read 16.7 MB (the researcher's
  own test, not on the studio's bucket). Re-encoding cuts to the frame;
  copying the stream snaps to a keyframe
  ([ffmpeg](https://ffmpeg.org/ffmpeg.html)).
- One file suits every network: 1080x1920, H.264, 30 fps, about 8 Mbps,
  AAC, index at the front
  ([YouTube](https://support.google.com/youtube/answer/1722171),
  [Instagram](https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media)).
  YouTube treats a square or upright video of up to 3 minutes as a Short;
  there is no API flag
  ([YouTube](https://support.google.com/youtube/answer/15424877)).
- Encoding a 20-second upright clip took 12 to 30 seconds of one CPU and
  290 to 515 MB of memory on a laptop. That does not fit beside the site
  in 512 MB.
- Mux and Cloudflare Stream cut but do not reframe or caption.
- Captions: ffmpeg burns them in through libass, which shapes complex
  scripts with HarfBuzz; a word-by-word highlight is ASS `\k` tags.
  Tibetan is untested there, and libass may not break Tibetan lines.
- YouTube's policies forbid storing copies of a video
  ([III.E.1.a](https://developers.google.com/youtube/terms/developer-policies)),
  and no API returns the file. Upload only is right.
- In the browser, WebCodecs encodes with the device's own video hardware
  ([MDN](https://developer.mozilla.org/Web/API/WebCodecs_API)). One
  article claims up to 20 times the speed of ffmpeg.wasm
  ([hughfenghen](https://hughfenghen.github.io/posts/2023/10/06/webcodecs-new-era-for-media-on-the-web-en));
  not measured here. Libraries seen and not vetted: Mediabunny,
  mp4box.js, FrameWorker (npm `framewebworker`).

## What was measured (22 December 2026)

With `ai` 7.1.5 and `@ai-sdk/google` 4.0.139, as installed, and the
studio's `GOOGLE_GENERATIVE_AI_API_KEY`.

**The key reaches two transcribers.** Google's list of models gives
`gemini-transcribe-1` (input up to 1,048,576 tokens) and
`gemini-3.5-transcribe` (98,304). The 17.04-second sample was counted as
427 audio tokens, about 25 a second. By that arithmetic
`gemini-3.5-transcribe` holds about 65 minutes, under the 75 the plan
allows a source, and `gemini-transcribe-1` holds hours. The SDK's own
examples name the smaller one; the studio asks for `gemini-transcribe-1`.

**Word times come back through the SDK.** `transcribe` with
`google.transcription("gemini-transcribe-1")` and
`providerOptions: { google: { wordTimestamp: true } }` answered in 4 to 5
seconds. Each word is one entry of `segments`, with `startSecond` and
`endSecond`; the result's `words`, `language` and `durationInSeconds` are
empty. Punctuation arrives attached to its word (`"waiting."`,
`"rises,"`). No direct call to Google is needed for this.

**A word's end can include the silence after it.** `gemini-transcribe-1`
gave "thought." as 14.88 to 16.00, ending where the next word begins;
`gemini-3.5-transcribe` gave 14.8 to 15.3 for the same word. Its times
are to a hundredth of a second, the other's to a tenth. A cut placed
after a word's end is therefore already in the pause.

**AAC and Opus are both taken.** The same sample as AAC in MP4
(128 kbps), Opus in Ogg and Opus in WebM (24 kbps, 16 kHz, mono) gave the
same words and the same times.

**One request can be large.** A 15 MB and a 61 MB WAV (the sample padded
with silence) were both accepted.

**The server's memory is the limit, not Google's.** The SDK sends the
audio as base64 inside one JSON body. Measured in Node with the network
replaced, so nothing was sent:

| Audio | Request body | Memory the call added |
| --- | --- | --- |
| 11 MB (an hour as 24 kbps Opus) | 15 MB | about 75 MB |
| 58 MB (an hour as 128 kbps AAC) | 77 MB | about 313 MB |

The second does not fit in the 512 MB service beside the site.

**The studio's AWS keys cannot see the bucket's settings.** Reading the
bucket's CORS rule with them is refused (403), as
[operations.md](operations.md) says it should be: the IAM user reaches
objects only. The rule documented there allows `PUT` and nothing else.
The bucket is in `ap-southeast-1`.

## Decisions

### Clips are chosen from a transcript, and code places the cuts

Accepted on 21 December 2026, on the mentor's advice.

Sources are talks: one or two people speaking, up to an hour. The meaning
is in the words, and a teaching cut at the wrong sentence can say
something the teacher did not. So the talk is transcribed once with a
time for every word, the words are split into numbered sentences, and the
agent that proposes clips answers with a first and a last sentence number
for each, a title and a reason. Code checks the numbers exist, turns them
into times from the words, and adds a short pad. The AI is never asked
for a time. It is the Script tool's rule for citations ("the model is not
trusted to cite correctly", `lib/script/citations.ts`) applied to time.

| Option | Cost per hour of video | Fit |
| --- | --- | --- |
| **Transcript, sentence numbers, cuts placed by code (chosen)** | about $0.20, nearly all transcription | Cuts land between words; the transcript also gives review, search and captions |
| The whole video to a video model | about $0.11, plus a transcript anyway for captions | Times to the second, no stated accuracy, answers vary |
| Topic boundaries without an LLM (ClipsAI) | Transcription only | Splits by topic; does not judge what stands alone |
| Transcript, and the LLM answers with times | as the first | The failure both simple open-source clippers show |

What follows from it: review is by reading; a start or an end moves by a
sentence; captions later come from the same words. A language with no
good transcriber has no clips, which is why Tibetan waits for the trial.
Laughter, chanting and gesture are not seen.

### ADR 2: Clips are made in the creator's browser first

**Status:** Accepted · **Date:** 22 December 2026 · **Deciders:** the
developer, who left the choice to the review's recommendation

**Context.** Making a clip is a cut, a reframe to 1080x1920 and an
encode: about one CPU for a few minutes and up to about 500 MB. The
service has 512 MB and a budget of $7 a month, so it cannot do this
itself. There are a handful of creators. The studio's AWS keys reach the
bucket's objects and nothing else, so anything new in AWS waits for
whoever holds the account. Since the change below, the browser already
opens the source to take out its sound, so a way to read video in the
browser arrives with the first phase whatever is chosen here. Tibetan
captions are wanted later, and the browser is the one place they are
known to be shaped correctly.

**Decision.** Clips are made in the creator's browser, with WebCodecs
through one media library, from the typed job that `renderPlan`
(`lib/clipper/rules.ts`) gives. No remote encoder is built now. One is
added, as option A below and reading the same job, when any of these
happens: the failure reasons kept on clips show creators whose devices
cannot make them; creators need clips made while the tab is closed; or
captions cannot be made to look right in the browser.

**Options considered.**

| | Complexity | Cost | Fit |
| --- | --- | --- | --- |
| **C. The creator's browser, a remote encoder only when needed (chosen)** | Medium to build, and the hard part (reading the source) is already needed for the sound. Hard to test without a real browser | Nothing | No new service, nothing for the AWS account's holder to set up. Depends on the device; the tab stays open |
| A. AWS Lambda beside the bucket | Medium, in new territory: an image, a role, a trigger, a deploy script | 400,000 GB-seconds a month free, then about 1 US cent a clip ([pricing](https://aws.amazon.com/lambda/pricing/)) | Works from any device, with the tab closed. ffmpeg is exact and testable on a laptop. Waits on the AWS account |
| E. Both from the first day | High: two renderers to build and keep alike | As A | The safest result, at twice the work before one creator has made a clip |
| B. Render Workflows | Medium | About 2 US cents for five minutes of one CPU ([limits](https://render.com/docs/workflows-limits.md)) | Same vendor, but its pages do not say whether ffmpeg is in the image or whether the product is past beta |
| F. A hosted rendering API | Low | Read as about 20 US cents a minute of output (Shotstack, from a third party's comparison): about $2 a talk | Nothing to run, and the dearest by far |
| D. Render's 2 GB plan | Low | $18 a month more, used or not | Declined: the budget is $7 |

**Trade-offs.** The choice is which path is built first, because both
read the same job and a clip's states allow either.

- _Being wrong about the browser_ costs some creators a wait: their
  device fails, they are told so, and the remote encoder is then built
  with a known reason. Nothing already built is thrown away.
- _Being wrong about Lambda first_ costs the set-up and the wait for the
  AWS account before anyone has made a clip, for a scale (a few talks a
  month) at which the browser costs nothing and asks nobody.
- The browser's weak points are known and each has an answer. A source
  it cannot decode (an iPhone's HEVC in a browser without the hardware
  for it) is refused with words, not a broken clip. `ctx.filter` is not
  dependable in Safari, so the blurred background is made by drawing the
  frame small and stretching it. Safari encodes sound only from version
  26, so a clip's sound is copied, not re-encoded, where it can be.
- Lambda's strong points, exact x264 quality and a test that runs real
  ffmpeg, are given up for now. `renderPlan` is still a pure function
  with its own tests; what turns it into canvas calls is checked in a
  real browser.
- The captions argument is weaker than it first looked: libass shapes
  through HarfBuzz, which knows Tibetan, and the studio can break the
  lines itself. It is a point for the browser, not the reason.

**Consequences.**

- Easier: the second phase needs no AWS work, no new permission and no
  new bill. The first clip can be made as soon as the page exists.
- Harder: a clip needs the device that asked for it, awake, until it is
  done. Quality depends on the device's encoder. There is no automatic
  test of the encode itself.
- A source uploaded on an earlier visit is no longer in the browser's
  hands. Until the bucket's CORS rule allows `GET` and `HEAD` from the
  studio's origin (and exposes `Content-Range` and `Accept-Ranges`), the
  page asks the creator to choose the same file again and checks it is
  the same one. With the rule, it reads the range it needs from a signed
  link.
- A clip the browser could not make goes back to `proposed` with what
  went wrong. `queued` and the worker's part in a clip's life exist only
  once a remote encoder does.
- To revisit: the three triggers above; and Lambda's sums, which rest on
  an assumed 3 minutes on 3 GB a clip (540 GB-seconds, about 0.9 US
  cents; ten clips a talk; about 74 talks a month inside the free
  allowance; a larger Render plan the cheaper only at about 235 talks a
  month).

**If the remote encoder is built.** A job is a small file the studio
writes to the bucket; the bucket's own notice of that file starts the
function, which reads the source by a signed link, writes the clip and a
note beside it, and never calls the studio. The studio needs no
permission it does not have today. The job files, the clips and the
sources sit under separate prefixes, so the function's own writes cannot
start it again. One function at a time and a budget alert keep a mistake
cheap.

## The changes of 22 December

Proposed in a review of the plan, then checked against the code and the
measurements above.

### The browser takes out the audio while the source uploads

The plan had the encoder extract the audio for the transcriber. Instead
the browser, which already holds the file, reads it as a stream, takes
out the audio track and uploads it as a second, small object. The
"listening" step sends that object to the transcriber, and the first
phase needs no encoder at all.

What the measurements add to the proposal:

- **The audio must be small, or must not be held in memory.** The
  proposal copies a phone's AAC track as it is, about 58 MB an hour.
  Google takes that, but the SDK's call would add about 313 MB to the
  service. So the browser re-encodes to mono at about 32 kbps wherever it
  can (WebCodecs `AudioEncoder`; about 14 MB an hour), and not only for a
  camera's uncompressed sound. Where a browser cannot encode, the copied
  track is acceptable only if the server sends it to Google as a stream
  and never as one string; that is a direct request in
  `lib/script/agents/transcribe.ts` in place of the SDK's call, built if
  the trial shows it is needed.
- **A cap on size does not cap cost.** Transcription is charged by the
  minute, and a small file can be long. As built, three things bound the
  charge and none of them reads the audio's header: a creator can bring
  five videos a day, the sound may be 64 MB at most (about four and a
  half hours at 32 kbps, one hour as a copied phone track), and the
  browser's own measure of the video is refused over 75 minutes before
  anything is sent. A transcript whose last word falls after 76 minutes
  fails the source. Reading the length from the header on the server was
  left out: it needs a parser for two containers to stop a creator who
  can already spend the same money in five honest uploads.
- **The audio keeps the video's clock.** A track that starts a little
  after the picture (an MP4 edit list) must keep that offset, or every
  word is early by it.
- **Uploaded sound is new to the studio.** Today sound is only ever made
  by the studio (`AUDIO_MIMES` in `lib/media-rules.ts` says so). The
  upload needs its own kind, its own types and its own sniffing.

Nothing the browser reports is trusted: the source's size is read from
the bucket, and the audio object's size is capped. A wrong audio file
harms only its creator's own proposals. If the tab closes before the
audio is in, the source stays `waiting`; its page says to delete it and
bring the video again, and a source still waiting after a day is removed.

### The browser can make the clip too

This became ADR 2 above. The browser path does not sit behind `lib/clipper/encoder.ts`, which the
server's worker calls. What the two paths share is one level up:
`renderPlan` in `lib/clipper/rules.ts`, a pure function from a clip to a
typed description of the job. The server turns that into ffmpeg
arguments; the browser turns it into canvas and WebCodecs calls.

- A clip made in the browser arrives through the ordinary upload and is
  checked like any other (size, type, the file's own first bytes) before
  it is called made. It is a video its creator uploaded, which Publish
  already accepts, so it adds no new risk.
- A source uploaded on an earlier day is read back from the bucket, so
  the bucket's CORS rule must also allow `GET` and `HEAD` from the
  studio's origin and expose `Content-Range` and `Accept-Ranges`. Someone
  with the AWS account changes it; the studio's keys cannot.
- Two renderers can give captions two looks. That is decided with
  captions, not before.

### What the first phase still rests on

Reviewing a proposal means playing the source between two times, with no
encoding. That holds only if the creator's browser plays the source from
a signed link, an iPhone's HEVC `.mov` included. The plan's answer to a
browser that cannot is a small preview copy, and making one needs an
encoder, which the first phase no longer has. If the trial finds such
browsers among the creators' devices, the preview is made in the browser
at upload or the remote encoder comes forward a phase. A signed link also
lasts an hour, less than a long review, so the page asks for a fresh one.

Sentences are another thing taken on trust. Splitting on punctuation
worked on the English sample. Whether the transcript carries the Tibetan
shad, the Hindi danda and the Chinese full stop, and what a "word" is in
a language written without spaces, is not known. Where punctuation is
missing, sentences are split at pauses.

## The first phase as built (22 December)

Bring a video, have it written down, read the proposals, adjust them.
Nothing is encoded yet. Where the code differs from the sections above,
this is what it does.

**The transcriber is asked directly, as a stream.** The SDK's call holds
the audio as one base64 string (313 MB of memory for a 58 MB track,
above). `lib/script/agents/transcribe.ts` posts to Google's
`interactions` address instead and makes the base64 from the stored
object a piece at a time, so the service holds a few megabytes whatever
the sound's size. A 61 MB request sent this way added about 110 MB while
it was being measured, most of it the test's own copy of the file. Words
arrive as `word_info` annotations with `start_offset` and `end_offset`
in seconds. Whether two words are written without a space between them
is read from the annotations' own indexes (one's end is the next one's
start) and never by slicing the text, because the indexes may count
bytes.

**The sound is taken out with Mediabunny** (1.66.8, MPL-2.0, loaded only
when a video is picked). `lib/clipper/sound.ts` tries Opus in WebM, then
AAC in MP4, both mono at 32 kbps, then a plain copy of the track. In
headless Chrome a 17-second, 6.5 MB H.264 and AAC file, as `.mp4` and as
`.mov`, became 67 KB of mono Opus in about 150 ms: about 14 MB an hour.
That file went through the real transcriber and came back as six
correctly timed sentences. One thing to know when changing it: the
bitrate is given as `new Quality({ bitrate })`. A bare number is read as
a quality factor, no codec can then be encoded, and the code falls
through to copying the track without saying why.

**The work runs after the answer, under a lease.** The route that hands
a source over answers at once and the listening and choosing go on in
`after` (`lib/clipper/worker.ts`). Each step is claimed on the source's
row for fifteen minutes. If the process stops, Render's ticker or the
next page that asks after the source picks the step up; three tries, and
then the source is failed with a reason. A choosing that fails leaves the
source `ready` with its transcript, so the creator can mark clips by
hand or ask again.

**The page plays the file the tab holds.** While the video is still
going up, and afterwards for as long as the tab is open, the player
reads the creator's own file. A page opened later plays the studio's
copy from a signed link and asks for a newer link when the one it has
stops working.

**Limits.** Five videos a day and twenty proposals a day for each
creator, 4 GB and 75 minutes a video, 20 GB of sources kept, counted
apart from the allowance for posts.

## The second phase as built (22 December)

Choose a clip's picture, make it, download it, post it. ADR 2 as
decided: the browser makes the file, and the studio only keeps it.

**Three shapes** (`SHAPES` in `lib/clipper/rules.ts`). "Upright,
cropped" is a 9:16 window on the picture, placed from left to right by a
number from 0 to 100 that the creator sets with a slider while a frame
drawn over the player shows the window. "Upright, whole picture" puts
the whole picture across the middle of an upright frame over a blurred,
darkened copy of itself. "As filmed" keeps the picture. `renderPlan`
turns a clip and the picture's size into what the encoder is told:
times, output size, crop or backdrop, bitrates. An upright clip is
between 720x1280 and 1080x1920 and never larger than the source gives
(a 1080p source makes 720x1280, a 4K one 1080x1920); a wide one is never
enlarged and never wider than 1920. Video is three bits a pixel a
second, sound 128 kbps AAC.

**Made with Mediabunny's conversion** (`lib/clipper/make.ts`): H.264 and
AAC in MP4, a key frame every two seconds, the index at the front of the
file. Run in headless Chrome on the real module, from an 18-second
1280x720 test video cut at 2.4 to 9.1 seconds:

- Upright, cropped, with the window in the middle and at the right edge: 720x1280.
- Upright, whole picture: 720x1280.
- As filmed: 1280x720.

All four ran 6.70 seconds at 30 frames a second, came to between 2.0 and
2.4 MB, and took between 0.7 and 2.4 seconds to make. Each file was H.264 High with AAC LC stereo at 48 kHz, `moov` before
`mdat`, and its first frame was the source's frame at 2.4 seconds. The
frames were looked at: the window falls where the slider says, and the
blurred shape shows the whole picture. The colours hold: the wide clip's first frame against the
source's, both read as BT.709, comes to 41 dB, which is the encoder's
loss and nothing more. (A first comparison looked shifted because the
test video carries no colour tags and the tool that grabbed its frame
read it as BT.601. Chrome reads an untagged 720p picture as BT.709,
plays it that way, and tags the clip BT.709, so a clip looks like the
video the creator watched.) The times are a desktop's with a hardware encoder on
a short cut, and say nothing of a phone.

**One clip at a time, in the tab** (`lib/clipper/making.ts`). The queue
lives outside any page, like the upload. A clip being made is a state of
the browser and never of the database: `clipper_clips.status` goes from
`proposed` to `made` and nowhere else, so a closed tab leaves no row
stuck in "making". The file comes from the copy the tab holds. On a
later day the card asks for the file again and takes it only if its size
is the size that was brought, because the bucket's CORS rule does not
let a page read a source back yet.

**A made clip is an ordinary upload for a post.** The browser asks for a
place (`POST /api/clipper/clips/<id>/file`), sends the file the way a
post's video goes, and `keepClipFile` ties it to the clip with what it
was made from (start, end, shape, place). Change any of those afterwards
and the card says the video is older than the clip; the earlier file
stays until the clip is made again. It counts against the posts'
allowance, at most 1 GB like any post's video. "Download" is a signed
link that names the file after the clip's title. "Post this clip" opens
a draft in Publish with the title and the file in it. A file that is in
a post outlives its clip and its source.

**"Clip" means one thing now.** The Script tool's voice-over used to
call each scene's sound a clip; its pages, messages and guide say
"recording" instead. Names in the code (`ClipView`, `MAX_CLIPS_PER_DAY`,
`scene-clip.tsx`) were left alone.

## The third phase as built (22 December)

Captions, from the same timed words, drawn in the browser as the clip
is made. The plan put captions after a trial that would say which
scripts render well; the trial is still owed, so captions are off until
a creator turns them on for a clip, and the creator reads the lines
before they are made part of the picture.

**Cues are cut a sentence at a time** (`cuesOf` in
`lib/clipper/captions.ts`). A sentence is split into pieces of about the
same width, none wider than 42 letters (a Chinese, Japanese or Korean
letter counts as two, a mark that sits on another letter as none), and a
piece ends early at a pause of 0.7 seconds. A cue never runs over two
sentences. Since clips begin and end on sentences, a cue is then the
same in whichever clip it falls and wherever the clip's ends are moved,
which is what lets a correction be kept by the place of the cue's first
word and still be there after the clip changes. A cue stays 0.3 seconds
after its last word, or runs on to the next when that begins within
half a second.

**A creator corrects a line, not a word.** The transcriber mishears
names and terms, and a wrong name burned into a picture is worse than no
caption. "Check the words" lists a clip's lines; a line typed over is
kept on the clip (`clipper_clips.caption_edits`), an emptied one shows
nothing, and one typed back to what was heard leaves nothing behind
(`tidyEdits`). The transcript itself is not changed. Word-by-word
highlighting was left out: it needs every word's time, which a corrected
line no longer has.

**The browser's own text drawing writes them** (`captionWriter` in
`lib/clipper/make.ts`), on every frame, over whichever shape the clip
has: white words, weight 600, on a dark plate with rounded corners, in
the studio's own fonts (Inter, then Noto Serif Tibetan, then the
device's). `layout` sets a cue in as few lines as it fits in, up to
three, as even as the words allow, breaking at spaces, after a Tibetan
tsheg or shad, and between Chinese letters; words that still do not fit
are made smaller. On an upright clip the lines' middle sits at 72% of
the height, clear of what the networks draw over the bottom; on a wide
one their foot sits at 93%.

Made in headless Chrome on the real module, from the same test video,
with made-up words in three scripts:

- English on an upright crop: two even lines ("Patience is not the /
  same as waiting."), then the long sentence in three cues.
- Tibetan on an upright crop and on the blurred shape: stacked letters
  and vowel signs shaped correctly, one line each, more room between
  lines.
- Chinese on a wide clip: one line each, no line beginning with a stop.

Each cue appeared at its own time counted from the clip's start (the
library hands every frame over already timed that way), and a captioned
clip took about a second to make, as an uncaptioned one does. A page of
the built app confirmed that the studio's fonts are found by name and
that the Tibetan file, which is not fetched until Tibetan is on screen,
is fetched when the caption writer asks for it. The Tibetan clips in
the test were set in the test machine's own Tibetan font, not the
studio's: the test page is not the app.

**Two renderers, one plan.** `renderPlan` now carries the captions
(cues, letter height, widest line, where they sit), so a remote encoder
could write the same cues as an ASS file. It would not set them
identically; that is still to be decided if one is built.

## A window that can be widened (22 December)

The developer ran migrations 0014 and 0015 and put a real talk through
the pages, signed in. The first thing it showed: a teacher stands at one
side of the picture and writes on a board at the other, and a 9:16
window holds neither, or one without the other. The only other upright
shape was the whole picture, which makes both small.

"Upright, cropped" now has a second slider, Closer to Wider. It is kept
as `spread`, 0 to 100 (`drizzle/0016_clipper_spread.sql`): the share of
the picture's spare width added to the window, so 0 is the 9:16 window
and 100 the whole width. `cropWindow` takes it; `renderPlan` gives a
widened window a backdrop, so the clip is still 9:16 and the part kept
sits across its middle on a blurred copy of itself. The library crops
and hands each frame over at the crop's own size; the drawing that set
the whole picture on a backdrop sets the part the same way. The frame
over the player widens as the slider is dragged.

Made in headless Chrome from the 1280x720 test video: a window widened
by a quarter at the left edge, by half in the middle, and to the whole
width, each 720x1280 H.264 with AAC, about a second each, each showing
the part asked for over its blurred copy. Migration 0016 was run on the
studio's database the same day, on the developer's word. The slider has
not been seen in the signed-in app by anyone but them.

Two things were considered and not built. A split clip (the speaker
above, the board below) fills the screen with both, and needs two
windows to place and a board that stays put. A crop that follows the
speaker is the plan's later step. Neither is needed to make this talk
usable.

## The pages, redrawn (22 December)

The developer asked for the pages to be easier to use, with drawings,
and not to look generated. What the first pages got wrong, seen in
screenshots of the real components with a talk of four clips:

- Every clip showed everything at once. Four clips were 1,900 pixels of
  sliders and buttons; ten would have been a wall. The clips are now a
  list of lines (play, title, times, how it stands) and one of them at
  a time is open. Opening a clip also draws its crop on the video.
- Nothing said how a clip stood without reading its foot. Each line now
  says Made, Changed since made, or how far the making is.
- The three shapes were three words in pills. They are three tiles, each
  with a drawing of what it does to the picture and a line under its
  name.
- "Propose clips again" was under the last clip. It is at the head of
  the list.
- Waiting was a spinner in a box. It is the three steps a video goes
  through, with the one under way.
- The front page led with an optional question, and nothing looked like
  a place to drop a file. It is now the place to drop it; the questions
  come once a file is in hand, and a file the Clipper cannot take is
  refused before anything is asked. A creator with no videos sees how
  the Clipper works, on its paper from the home page.
- Removing a clip that had a video made of it removed the video without
  asking. It asks.

Six drawings were added to the studio's own icons for this
(`scripts/icons/drawings.mjs`): an upload, scissors, captions, and the
three shapes.

Looked at in a preview of the real components at 390, 820 and 1180
pixels, light and dark, in every state the page has. Not looked at in
the signed-in app, on a phone, or with a screen reader.

## The trial still owed

Run from a laptop on real talks (English, Hindi or Chinese, an
interpreted one, two or three Tibetan). Nothing is written to the
database.

1. Does `gemini-transcribe-1` give every word a time to the end of an
   hour-long talk? (Through the SDK: yes on a short sample.)
2. Tibetan: Monlam AI, AssemblyAI Universal-2, Groq Whisper large-v3 and
   Gemini, read and judged by a Tibetan reader.
3. Do the proposals stand alone? One call against ten-minute sections.
4. On the remote encoder, if one is chosen: time and memory for a
   60-second upright clip read from the bucket; is libass there, and does
   a Tibetan caption render?
5. Does the browser play a 4 GB source from a signed link, an iPhone's
   HEVC `.mov` included?
6. Audio in the browser: extract and re-encode from a 4 GB, one-hour
   source in Chrome on a laptop, in Safari on an iPhone, and from a
   camera file with uncompressed sound. Time, memory, size, and which
   browsers can encode at all.
7. Do the word times from the browser's audio match the video?
8. Encoding in the browser: a 60-second upright clip (1080x1920, H.264,
   AAC) on an ordinary laptop and a mid-range Android phone, in each
   shape. Play it, and post it to a test channel.
9. With the CORS rule changed, can the browser read a range of a source
   from a signed link and decode it?
10. Does each language's transcript carry sentence punctuation, and what
    does it call a word in Tibetan and Chinese?

## Not verified

- Every price above, and Lambda's free allowance lasting.
- That `gemini-transcribe-1` hears a real teaching well in any language.
  The sample was a computer's voice.
- Speaker labels on a talk longer than 15 minutes.
- Anything about WebCodecs on the creators' own devices: only headless
  Chrome on a desktop has made a clip.
- A clip's colours from a camera's own file (tagged, HDR or 10-bit: an
  iPhone's HEVC). The test video was 8-bit and untagged.
- A clip made from a real talk, played on a phone and sent to a network.
- Captions from a real transcript: how the transcriber's own words and
  punctuation split into cues in each language, and whether a Tibetan
  reader finds the lines broken where a reader would break them.
- Captions in the studio's Tibetan font on a made clip, and in any
  script on Safari or a phone.
- Shotstack's price, and whether Render Workflows can run ffmpeg.
