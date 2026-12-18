/* The skills: formats chosen on the Write page
   (components/script/skill-picker.tsx), each a starting point for a
   story, which sets what the creator would otherwise choose (the length, the parts the
   plan is written in, what the agents are told about the format) and
   leaves all of it to be changed. Why these six, and the eight not built
   yet, is in docs/skills-research.md.

   A story planned from a skill keeps the skill's id in its brief
   (`Brief.skill` in lib/script/rules.ts), so the plan card, the writer
   and a revision all read the same beats. A brief with no skill is the
   studio's own story, in the six beats every story had before skills.
   Safe to import in the browser. */

export type Beat = { key: string; label: string; hint: string }

/** How one of the brief's three fixed parts is named in a skill: they keep their meaning, since the pictures are drawn from them. */
export type FieldLabel = { label: string; hint: string }

export type Skill = {
  id: string
  name: string
  /** What it makes, in a line. */
  summary: string
  /** What the creator does with it, for the skill's card. */
  detail: string
  /** The length it opens at, one of DURATIONS. */
  durationSeconds: number
  /** What the brief's meaning, character and setting are called in this format. */
  fields: { meaning: FieldLabel; character: FieldLabel; setting: FieldLabel }
  /** The parts the plan is written in, in order. */
  beats: readonly Beat[]
  /** For the story agent: what this format is, in place of what a story is. */
  plan: string
  /** For the writer: how this format is written, in place of how a story is. */
  write: string
  /** Ideas to start from, as on the Write page. */
  ideas: { label: string; prompt: string }[]
  /** What the box asks, before anything is written. */
  question: string
  placeholder: string
}

const STORY_FIELDS: Skill["fields"] = {
  meaning: { label: "What it means", hint: "One sentence. Everything in the story serves it." },
  character: { label: "Who it is about", hint: "The main character, and what they want." },
  setting: { label: "Where it happens", hint: "" },
}

/* The studio's own story: the six beats the team's coach teaches. It is
   what the Write page plans when no skill is chosen, and what every brief
   written before skills is. Not listed in the directory. */
export const STORY: Skill = {
  id: "story",
  name: "Story",
  summary: "A story with a character who changes",
  detail: "",
  durationSeconds: 120,
  fields: STORY_FIELDS,
  beats: [
    { key: "hook", label: "Hook", hint: "The first thing seen or heard, which makes the listener stay." },
    { key: "conflict", label: "Conflict", hint: "What goes wrong for the character, or what they want and cannot have." },
    { key: "journey", label: "Journey", hint: "What they try, and what it costs them." },
    { key: "turningPoint", label: "Turning point", hint: "The moment something is seen differently." },
    { key: "transformation", label: "Transformation", hint: "How the character has changed, shown in what they do." },
    { key: "lesson", label: "Lesson", hint: "What the listener carries away, said once and lightly." },
  ],
  plan: `- It means one thing, which you can say in one sentence. Everything in the story serves that sentence.
- It has a main character with a want. The listener should know within the first scene who it is about and what they are after. A child, an animal, a novice monk, a shopkeeper: someone a child can stand beside.
- It holds together on its own terms. A miracle is fine in a jataka; a character who is kind in one scene and cruel in the next for no reason is not. Every turn follows from what came before.
- Its emotion comes from events, not from telling the listener how to feel. Something happens, the character does something about it, others react, in that order.
- It is told in six beats, in this order, and every beat is present:
  Hook: the first image or moment, the strongest you have, which makes the listener stay.
  Conflict: what goes wrong, or what the character wants and cannot have.
  Journey: what they try, and what it costs them. In a short story this is one or two attempts.
  Turning point: the moment something is seen differently. Often where the teaching enters, through a person, a memory or an event, never a lecture.
  Transformation: the character changed, shown in what they do now, not said.
  Lesson: what the listener carries away, said once and lightly, in words a child would keep.`,
  write: `- Let events carry the feeling. Something happens, the character does something, others react, in that order. Do not tell the listener what to feel.
- Show the change in what the character does, not in what the narrator says about them.
- Say the lesson once, lightly, in words a child would keep, at the end.`,
  ideas: [
    { label: "Patience for children", prompt: "A story about patience, for a child whose friend was unkind to them" },
    {
      label: "What the Buddha said about anger",
      prompt: "What the Buddha taught about anger, and one thing to try the next time it rises",
    },
    { label: "Loving-kindness for beginners", prompt: "An introduction to loving-kindness meditation for someone who has never tried it" },
    { label: "Impermanence and the seasons", prompt: "Impermanence, told as a story through the changing of the seasons" },
  ],
  question: "What story would you like to tell?",
  placeholder: "A story about patience, for a child whose friend was unkind to them",
}

/* The six formats the directory offers. Each one's beats and guidance are
   drafted in docs/skills-research.md, "Beats for the six launch skills". */
export const SKILLS: readonly Skill[] = [
  {
    id: "jataka",
    name: "Jataka tale",
    summary: "A past life of the Buddha, told for children",
    detail:
      "Choose a tale, or a quality such as generosity or patience, and get it planned in the six beats of a story, ready to be drawn as a picture book.",
    durationSeconds: 180,
    fields: {
      meaning: { label: "What it means", hint: "The perfection the tale shows, in one sentence." },
      character: { label: "Who the Bodhisattva is", hint: "In this life: an animal, a king, a merchant. And what they want." },
      setting: { label: "Where it happens", hint: "" },
    },
    beats: [
      { key: "hook", label: "Hook", hint: "Who the Bodhisattva is in this life, shown in one picture." },
      { key: "conflict", label: "Conflict", hint: "The danger, or the choice, that faces them." },
      { key: "journey", label: "Journey", hint: "What they do, and what it costs them." },
      { key: "turningPoint", label: "Turning point", hint: "The act of giving, patience or wisdom the tale is told for." },
      { key: "transformation", label: "Transformation", hint: "What changes for the others in the tale." },
      { key: "lesson", label: "Lesson", hint: "The perfection it shows, said once, in a child's words." },
    ],
    plan: `This is a jataka tale: a story of one of the Buddha's past lives, when as the Bodhisattva he was an animal, a king, a merchant or a hermit, told for children.
- Tell a jataka that exists. Search the library for it, and keep to its events; if the creator names a quality rather than a tale, find a tale that shows it. Do not invent a jataka and present it as one of the collection.
- It means one thing: the perfection the tale shows (generosity, patience, effort, wisdom, truthfulness, loving-kindness). Say it in one sentence.
- The Bodhisattva is the main character, and the listener knows within the first scene who they are in this life and what they face.
- Its six beats, in this order, every one present:
  Hook: who the Bodhisattva is in this life, in the strongest picture you have.
  Conflict: the danger or the choice that faces them.
  Journey: what they do, and what it costs them.
  Turning point: the act of giving, patience or wisdom the tale is told for.
  Transformation: what changes for the others in the tale because of it.
  Lesson: the perfection it shows, said once, in words a child would keep.
- Keep the tale gentle enough for a child: where the original is violent, tell what happens without dwelling on it.
- The teaching names the tale (its name or number in the collection where the library gives it) and the perfection.`,
    write: `This is a jataka tale for children, to be drawn as a picture book.
- Tell it as a storyteller would: "Long ago, the Bodhisattva was born as a monkey..." Let events carry the feeling.
- Show the act the tale is told for; do not explain it.
- Say the lesson once, lightly, in a child's words, at the end.
- Picture each scene so it could be a page of a book: one place, the Bodhisattva and at most one other, one clear action.`,
    ideas: [
      { label: "The monkey king", prompt: "The jataka of the monkey king who made a bridge of his own body for his troop" },
      { label: "The hare in the moon", prompt: "The jataka of the hare who offered himself to a hungry traveller" },
      { label: "A tale of patience", prompt: "A jataka that shows patience, for children aged six to nine" },
    ],
    question: "Which jataka would you like to tell?",
    placeholder: "The jataka of the hare who offered himself to a hungry traveller",
  },
  {
    id: "verse-explainer",
    name: "Verse explainer",
    summary: "One verse, in plain words",
    detail:
      "Bring a verse from the WeBuddhist library, or name a theme and one is found. It is read, said in everyday words, shown in a moment from ordinary life, and read again.",
    durationSeconds: 60,
    fields: {
      meaning: { label: "What the verse says", hint: "In one everyday sentence." },
      character: { label: "Who is on screen", hint: "The person the pictures follow, and what they are going through." },
      setting: { label: "Where it is seen", hint: "The place the pictures are in." },
    },
    beats: [
      { key: "verse", label: "Verse", hint: "The verse, read in full, as the WeBuddhist library has it." },
      { key: "plainWords", label: "Plain words", hint: "What it says, in one or two everyday sentences." },
      { key: "example", label: "Example", hint: "One moment from ordinary life where it is true." },
      { key: "return", label: "Return", hint: "The verse again, or its key line, now heard differently." },
    ],
    plan: `This is a verse explainer: one verse from the texts, made plain in under a minute.
- It rests on one verse from the WeBuddhist library. When the creator chose a passage, it is the verse. Otherwise search for a verse that fits their theme, and choose one that can be followed on one hearing: short, concrete, about life rather than a list of terms. Never use a verse you did not find in the library.
- The meaning is what the verse says, in one everyday sentence.
- The character is the person the pictures follow (a commuter, a parent, a student), and the setting is where they are. They are not in a story; they are the example made visible.
- Its four beats, in this order:
  Verse: the verse as the library gives it, with its text and number.
  Plain words: what it says, in one or two everyday sentences.
  Example: one moment from ordinary life where it is true, small and recognisable.
  Return: the verse, or its key line, again, now heard differently.
- The teaching names the text, the verse's number where the library gives it, and the passage's id.`,
    write: `This is a verse explainer, under a minute long.
- The verse is the one exception to giving the essence: in the Verse beat, read the verse in the words the library gives, exactly, in quotation marks, with its marker, and say which text it is from. Everything else is in your own words.
- Plain words: one or two sentences a listener could repeat.
- Example: one moment, told in the present tense, that the listener has lived.
- Return: the key line again, and stop. No summary after it.`,
    ideas: [
      { label: "Anger and the Dhammapada", prompt: "A verse from the Dhammapada about anger, for people who lose their temper at work" },
      { label: "A verse for the morning", prompt: "A short verse to start the day with, for busy parents" },
      { label: "Shantideva on patience", prompt: "A verse from the Way of the Bodhisattva about patience" },
    ],
    question: "Which verse, or what theme?",
    placeholder: "A verse from the Dhammapada about anger, for people who lose their temper at work",
  },
  {
    id: "one-word",
    name: "One word explained",
    summary: "One Buddhist term, in under a minute",
    detail:
      "Name a word such as dukkha, bodhicitta or tonglen and get what it means, one picture that makes it stay, and where to notice it today. Made to be a series.",
    durationSeconds: 60,
    fields: {
      meaning: { label: "What the word means", hint: "In one sentence, as the teaching uses it." },
      character: { label: "Who is on screen", hint: "The person the pictures follow." },
      setting: { label: "Where it is seen", hint: "The place the pictures are in." },
    },
    beats: [
      { key: "word", label: "The word", hint: "The word as it is said, and what it is often taken to mean." },
      { key: "meaning", label: "What it means", hint: "Its meaning in the teaching, in one sentence." },
      { key: "image", label: "An image", hint: "One picture or comparison that makes it stay." },
      { key: "tryIt", label: "Try it", hint: "Where to notice it today." },
    ],
    plan: `This is one word explained: a single Buddhist term, made clear in under a minute, as one of a series.
- The creator names the word. Keep to that one word; do not explain the words around it.
- Search the library for a passage where the word is taught, so the meaning rests on the texts and not on a dictionary.
- Its four beats, in this order:
  The word: how it is said, its language (Pali, Sanskrit, Tibetan), and what people often take it to mean.
  What it means: its meaning in the teaching, in one sentence.
  An image: one comparison or picture that makes it stay.
  Try it: one place in the listener's day where they can notice it.
- The teaching names the word, its language, and the text it comes from.`,
    write: `This is one word explained, under a minute long, and one of a series.
- Open with the word itself, said clearly; the title is the word.
- Correct the common reading gently, without making the listener wrong for holding it.
- Give one image, not several.
- End on where to notice it today, and stop.`,
    ideas: [
      { label: "Dukkha", prompt: "Dukkha, for people who think Buddhism says life is suffering" },
      { label: "Bodhicitta", prompt: "Bodhicitta, for someone new to Tibetan Buddhism" },
      { label: "Tonglen", prompt: "Tonglen, and why it is not about taking on other people's pain to suffer it" },
    ],
    question: "Which word would you like to explain?",
    placeholder: "Dukkha, for people who think Buddhism says life is suffering",
  },
  {
    id: "everyday-problem",
    name: "Everyday problem",
    summary: "A teaching for anger, grief, sleep or worry",
    detail:
      "Name something people struggle with and get the teaching that helps, from the WeBuddhist library, and one thing to try that takes under a minute.",
    durationSeconds: 120,
    fields: {
      meaning: { label: "What helps", hint: "The one idea that helps, in a sentence." },
      character: { label: "Who is on screen", hint: "The person with the problem, and the moment they are in." },
      setting: { label: "Where it is seen", hint: "The place the pictures are in." },
    },
    beats: [
      { key: "problem", label: "The problem", hint: "The moment the viewer knows, put in their own words." },
      { key: "underneath", label: "Why it hurts", hint: "What the teaching says is going on underneath." },
      { key: "teaching", label: "The teaching", hint: "The one idea that helps, with its source." },
      { key: "practice", label: "One thing to try", hint: "A single practice that takes under a minute." },
    ],
    plan: `This is an everyday problem: a teaching applied to something people struggle with, such as anger, grief, worry, comparison or sleeplessness.
- Begin from the moment the viewer knows, in their words, not the teaching's.
- Search the library for the teaching that helps, and build on one idea, not a survey.
- Its four beats, in this order:
  The problem: one recognisable moment, told so the viewer thinks "that is me".
  Why it hurts: what the teaching says is going on underneath.
  The teaching: the one idea that helps, and the text it comes from.
  One thing to try: a single practice that takes under a minute, which the viewer can do the next time.
- Do not promise what the practice will do for anyone's health, and do not offer it in place of care: for grief, anxiety or sleeplessness, it sits beside other help.`,
    write: `This is an everyday problem, told to one person who has it.
- Open in the moment itself, in the second person and the present tense.
- Be warm and plain; never tell the viewer they are wrong to feel what they feel.
- Give the practice as steps that can be followed while listening.
- Do not promise results, and do not offer the practice in place of care.`,
    ideas: [
      { label: "Anger at work", prompt: "Anger at a colleague who takes credit for your work" },
      { label: "Can't sleep", prompt: "Lying awake at night with a mind that will not stop" },
      { label: "Comparing yourself", prompt: "Comparing yourself to other people on social media" },
    ],
    question: "What are people struggling with?",
    placeholder: "Anger at a colleague who takes credit for your work",
  },
  {
    id: "guided-meditation",
    name: "Guided meditation",
    summary: "A paced script, with room to practise",
    detail:
      "Choose a practice, such as the breath, loving-kindness or a body scan, and get a script read slowly, with silences written in and few, slow pictures.",
    durationSeconds: 300,
    fields: {
      meaning: { label: "What the practice is", hint: "The practice and what it cultivates, in a sentence." },
      character: { label: "Who is on screen", hint: "The figure or the scene the pictures rest on, if any." },
      setting: { label: "Where it is seen", hint: "A calm place the pictures stay in." },
    },
    beats: [
      { key: "settling", label: "Settling", hint: "Posture, and arriving where you are." },
      { key: "breath", label: "Breath", hint: "Coming to the breath." },
      { key: "practice", label: "The practice", hint: "The meditation itself, with its silences." },
      { key: "comingBack", label: "Coming back", hint: "Opening the eyes and returning to the day." },
      { key: "dedication", label: "Dedication", hint: "Offering the benefit to others, in one line." },
    ],
    plan: `This is a guided meditation: a script read slowly to someone practising as they listen.
- Choose one practice and keep to it: the breath, loving-kindness, a body scan, compassion, or what the creator names. If they name a tradition or a teacher, stay with it.
- Search the library when the practice comes from a text (the Metta Sutta, for loving-kindness) so the instructions rest on it.
- The character and the setting are what the pictures rest on: often no person at all, a lamp, a still lake, a cushion by a window.
- Its five beats, in this order:
  Settling: posture, and arriving where you are.
  Breath: coming to the breath.
  The practice: the meditation itself; most of the time goes here, with long silences.
  Coming back: opening the eyes and returning to the day.
  Dedication: offering the benefit to all beings, in one line.
- Do not promise what the practice will do for anyone's health.`,
    write: `This is a guided meditation, read slowly to someone practising as they listen.
- Speak in short, calm instructions in the second person: "Let the breath come and go on its own."
- Leave room to practise. A silence is a scene of its own: its notes say what is on screen, and its Audio note gives the silence and its length, as "[Audio: silence, twenty seconds]"; its words are one short line, such as "Stay here for a while." The silences count toward the length: a five-minute meditation may be only half words.
- Ask for few pictures, and slow ones: the same place in changing light rather than a new place every scene.
- End with the dedication, in one line, and stop.`,
    ideas: [
      { label: "Breath for beginners", prompt: "Five minutes on the breath, for someone who has never meditated" },
      { label: "Loving-kindness", prompt: "Loving-kindness, starting with yourself and widening to everyone" },
      { label: "Before sleep", prompt: "A gentle body scan to fall asleep to" },
    ],
    question: "Which practice would you like to guide?",
    placeholder: "Five minutes on the breath, for someone who has never meditated",
  },
  {
    id: "holy-day",
    name: "Holy day",
    summary: "Losar, Saga Dawa, Vesak and more",
    detail: "Name a holy day and get what it is, what it remembers, how it is kept, and one thing the viewer could do on the day.",
    durationSeconds: 60,
    fields: {
      meaning: { label: "What the day is", hint: "In one sentence." },
      character: { label: "Who is on screen", hint: "Who the pictures follow: a family, a monk, a pilgrim." },
      setting: { label: "Where it is seen", hint: "A temple, a home, a pilgrimage." },
    },
    beats: [
      { key: "day", label: "The day", hint: "Its name, and when it falls: the date comes from you, not the AI." },
      { key: "remembers", label: "What it remembers", hint: "The event in the Buddha's life or the tradition it marks." },
      { key: "kept", label: "How it is kept", hint: "What people do: offerings, practice, gatherings." },
      { key: "invitation", label: "An invitation", hint: "One thing the viewer could do that day." },
    ],
    plan: `This is a holy day: what a Buddhist holy day is, what it remembers and how it is kept, for people who may not know it.
- The creator names the day (Losar, Saga Dawa, Vesak, Lhabab Duchen, Chotrul Duchen, or another). If they name a tradition or a country, keep to how it is kept there.
- Never give a calendar date from memory: the dates move with the lunar calendar and differ between traditions. Give the date only if the creator gave it; otherwise say in which lunar month it falls, and write in the beat that the creator should add this year's date.
- Search the library for the event the day remembers, so the account rests on the texts.
- Its four beats, in this order:
  The day: its name, what it means, and when it falls.
  What it remembers: the event in the Buddha's life or the tradition it marks.
  How it is kept: what people do, concretely.
  An invitation: one thing the viewer could do that day, wherever they are.`,
    write: `This is a holy day, explained in about a minute to someone who may not know it.
- Give a calendar date only if the plan gives one; never add one.
- Name the day clearly at the start; it is the title.
- Show how it is kept in concrete things: lamps, prostrations, circling a stupa, giving.
- End on the invitation, warmly, without pressure.`,
    ideas: [
      { label: "Saga Dawa", prompt: "Saga Dawa, for people outside the Tibetan tradition" },
      { label: "Losar", prompt: "Losar, the Tibetan new year, and how families keep it" },
      { label: "Vesak", prompt: "Vesak, and what it remembers" },
    ],
    question: "Which holy day?",
    placeholder: "Saga Dawa, for people outside the Tibetan tradition",
  },
]

/** The skill with `id`: the studio's own story for none, and null for an id that is no skill. */
export function skillFor(id: string | null | undefined): Skill | null {
  if (id === undefined || id === null || id === STORY.id) return STORY
  return SKILLS.find((skill) => skill.id === id) ?? null
}

/** The skill a brief was planned with. A brief names one that exists (lib/script/rules.ts checks), so this is never null for one. */
export const skillOf = (brief: { skill?: string | null }): Skill => skillFor(brief.skill) ?? STORY
