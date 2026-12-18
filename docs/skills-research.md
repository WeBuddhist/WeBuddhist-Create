# Skills: which formats to offer and how each is shaped

Research done on 18 December 2026, before skills were built. It
covers two questions: which formats Buddhist creators and other creator
tools already use, and which of them the studio should offer as skills.
Read it before adding a skill or changing what a skill sets.

What other tools offer comes from their own pages. What Buddhist creators
post comes from creator indexes, news features and one academic paper. The
link is beside each claim. None of it is a systematic study, so read the
numbers as a sign of what works, not as measurements.

## What a skill is

A skill is a starting point for the Script tool. It fills in what the
creator would otherwise choose, and the creator can still change all of it:

| Setting | What the skill decides |
| --- | --- |
| Length | One of the values in `DURATIONS` (`lib/script/rules.ts`) |
| Beats | The parts the plan is written in, each with a label and a hint |
| Passage | Whether the creator must start from a WeBuddhist library passage |
| Pictures | A style and palette for the characters and storyboard, or none |
| Voice | The pace of the voice-over: normal, or slow with pauses |
| Where it goes | The shape it is made for: a 9:16 short, a long video, a storybook or a picture post |

The studio's own story has six beats: hook, conflict, journey, turning
point, transformation, lesson. These suit a story with a character. A
teaching or a practice has no character and no conflict, so those skills
bring their own beats.

How it is built (`lib/script/skills.ts`): a plan made from a skill keeps
the skill's id in the brief (`Brief.skill`), and the plan card, the writer
and a revision read the beats from it. A brief with no skill is the
studio's own story, which every brief written before skills is, so no
database change was needed. Each skill also renames the brief's meaning,
character and setting for its format ("Who is on screen" in a verse
explainer); they keep their meaning, because the pictures are drawn from
them. Skills have no page of their own. They are chosen in a picker at the foot
of the Write page's box, beside the length, which reads "Story" until
another format is chosen (`components/script/skill-picker.tsx`).

## What other tools offer

- Higgsfield's [Faceless video skill](https://higgsfield.ai/skills/faceless)
  turns a topic into a script, scenes, voice-over and video, in one visual
  style. Its [skills hub](https://higgsfield.ai/supercomputer/skills) lists
  styles, such as editorial motion graphics, rather than subject formats.
  [Faceless Studio](https://higgsfield.ai/blog/faceless-youtube-videos-faceless-studio)
  offers 16:9 and 9:16 with 12 style presets, up to 5 minutes.
- Krea's [faceless video skill](https://www.krea.ai/skills/faceless-video)
  asks for a topic, a length, a shape, a visual style and a narration choice.
  These are the same settings as the table above.
- Template libraries for faith content, such as
  [Magiclight's religion templates](https://magiclight.ai/templates/religion/),
  are mostly Christian, and none are Buddhist formats.

What these tools have in common: a skill sets the length, the shape, the
style and the voice. None of them sets the structure of a teaching. That is
the gap the studio can fill.

## What Buddhist creators post

- For Buddhism creators over three months, 79% of TikTok posts were videos
  and 21% photo carousels. On YouTube, 51% were Shorts and 49% long videos
  ([creator index](https://influencers.club/index/category/religion-and-spirituality/buddhism/)).
- Common types: short plain-English teachings, Buddhist teachings applied to
  everyday problems (sleep, anxiety), short guided meditations, and narrated
  or animated Jataka tales
  ([Feedspot list](https://videos.feedspot.com/buddhist_youtube_channels/),
  [Religion News](https://religionnews.com/2024/12/26/these-faith-and-spirituality-influencers-kept-us-glued-to-our-phones-in-2024)).
- One monk on TikTok posts simple clips, his face or an illustration, over a
  voice-over of a Buddhist tale or teaching. This is close to what the
  studio makes.
- Long religious videos on YouTube are mostly lectures
  ([arXiv](https://arxiv.org/html/2509.10957v1)).
- Across about 12,800 faith videos, motivational videos were the most
  common format and broke out most often. Of the hooks, a surprising
  statement did best, at 32.7%
  ([Virlo](https://virlo.ai/tiktok-ideas/faith)). This is the vendor's own
  data, over about six weeks.

## The list

Fourteen skills in four groups. The six marked **launch** are the ones to
build first: between them they cover stories, teachings, practice and the
calendar, and they need the least new work.

### Stories (the six beats work as they are)

| Skill | What it is | Length | Notes |
| --- | --- | --- | --- |
| **Jataka tale** (launch) | A past-life story of the Buddha, told for children | 3–5 min | Can become a Storybook |
| Life of a master | One episode from the life of a teacher such as Milarepa or Atisha | 2 min | See the open question below |
| Modern parable | A teaching retold in everyday life today | 60 s | |
| Bedtime story | A gentle story for young children | 3 min | Slow voice, soft pictures |

### Teachings (their own beats)

| Skill | What it is | Length | Notes |
| --- | --- | --- | --- |
| **Verse explainer** (launch) | One verse in plain words | 60 s | Must start from a passage |
| **One word explained** (launch) | One term, such as dukkha, bodhicitta or tonglen | 30–60 s | Works as a series |
| **Everyday problem** (launch) | A teaching applied to anger, grief, sleep or worry | 60–120 s | |
| A common misunderstanding | Corrects one idea, such as "karma is punishment" | 60 s | The hook surprises, but only to correct a mistake, never as clickbait |
| A question answered | One viewer's question, answered from the texts | 60–120 s | |

### Practice

| Skill | What it is | Length | Notes |
| --- | --- | --- | --- |
| **Guided meditation** (launch) | A paced script with pauses | 3–10 min | Slow voice, few and slow pictures |
| One-minute practice | A breath, a loving-kindness phrase, a mindful pause | 30–60 s | |
| Prayer or mantra with its meaning | Recited line by line, each with its translation | 1–3 min | Must start from a passage |

### Calendar and posts

| Skill | What it is | Length | Notes |
| --- | --- | --- | --- |
| **Holy day** (launch) | Losar, Saga Dawa, Vesak, Lhabab Duchen, Chotrul Duchen: what the day is and how people keep it | 60 s | |
| Wisdom card | A quote as a picture or carousel post | none | No video; needs a picture-post output |

### Left off

- **Dharma talk recap.** The homepage card shows it, but it cuts a real
  recording into clips. That is the Clipper tool's work, so it waits for
  Clipper.
- **Monastery life.** It needs real footage, which the studio cannot make.

## Beats for the six launch skills

Each beat has a label and a hint, as in `BEATS`. The hints are written for
the agent that drafts the plan and for the creator who edits it.

### Jataka tale

The six story beats, with hints for this kind of story:

| Beat | Hint |
| --- | --- |
| Hook | Who the Bodhisattva is in this life (an animal, a king, a merchant), shown in one picture |
| Conflict | The danger or the choice that faces them |
| Journey | What they do, and what it costs them |
| Turning point | The act of giving, patience or wisdom the story is told for |
| Transformation | What changes for the others in the story |
| Lesson | The perfection it shows, said once, in a child's words |

Length 3 min. Pictures in a picture-book style. Ends ready for a Storybook.

### Verse explainer

| Beat | Hint |
| --- | --- |
| Verse | The verse, read in full, as the library has it |
| Plain words | What it says, in one or two everyday sentences |
| Example | One moment from ordinary life where it is true |
| Return | The verse again, or its key line, now heard differently |

Length 60 s. The verse comes from the WeBuddhist library: the passage the
creator brought, or one the agent searches for. It is the one place a
passage is quoted exactly; every other part follows the essence rule.

### One word explained

| Beat | Hint |
| --- | --- |
| The word | The word as it is said, and what it is often taken to mean |
| What it means | Its meaning in the teaching, in one sentence |
| An image | One picture or comparison that makes it stay |
| Try it | Where to notice it today |

Length 30–60 s. The title names the word, so the skill can make a series.

### Everyday problem

| Beat | Hint |
| --- | --- |
| The problem | The moment the viewer knows, put in their own words |
| Why it hurts | What the teaching says is going on underneath |
| The teaching | The one idea that helps, with its source |
| One thing to try | A single practice that takes under a minute |

Length 60–120 s. A passage is optional but suggested.

### Guided meditation

| Beat | Hint |
| --- | --- |
| Settling | Posture, and arriving where you are |
| Breath | Coming to the breath |
| The practice | The meditation itself, with pauses written in |
| Coming back | Opening the eyes and returning to the day |
| Dedication | Offering the benefit to others, in one line |

Length 5 min. A silence is a scene of its own, with one short spoken line
and its length in the Audio note, as `[Audio: silence, twenty seconds]`.
Ask for a few slow pictures, not a new place in every scene.

### Holy day

| Beat | Hint |
| --- | --- |
| The day | Its name and when it falls this year |
| What it remembers | The event in the Buddha's life or the tradition it marks |
| How it is kept | What people do: offerings, practice, gatherings |
| An invitation | One thing the viewer could do that day |

Length 60 s. The date for the year must come from a source the creator can
check, never from the model's memory.

## Open questions

- **Pictures of the Buddha and of real teachers.** Should the studio ever
  generate them? Some traditions and lineages feel strongly about this.
  "Life of a master" may need a rule against showing a real person's
  likeness, and Jataka tales may need a rule about how the Buddha is drawn.
  The team should decide before these skills are built.
- **Pauses.** A meditation's silences are written in the Audio note for
  now. The voice step does not leave the silence in the recording, and the
  scene times do not count it. A recording with real silences needs both.
- **The Library tool's hand-off.** "Write a story from this" opens the
  Write page with the passage but no skill. A verse explainer started from
  the Library has to have its skill chosen again.
- **Picture posts.** The wisdom card needs an output that is a picture
  rather than a video. It could come from the storyboard's frames.
