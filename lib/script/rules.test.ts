import { describe, expect, it } from "vitest"

import {
  briefSchema,
  castIn,
  citationText,
  citedKeys,
  countWords,
  DEFAULT_DURATION,
  DEFAULT_VOICE,
  durationLabel,
  DURATIONS,
  encodePassageRef,
  generateInput,
  isDuration,
  isVoice,
  keepMarkers,
  MAX_TAG_LENGTH,
  MAX_TAGS,
  measuredDurations,
  parsePassageRef,
  planSchema,
  readerLink,
  scenes,
  scenesAsText,
  spokenSeconds,
  tidyTags,
  timeLabel,
  plainText,
  VOICES,
  withoutCues,
  withoutMarkers,
  wordsFor,
} from "@/lib/script/rules"
import { skillFor, SKILLS, STORY } from "@/lib/script/skills"

describe("lengths", () => {
  it("offers the stops on the slider and nothing between them", () => {
    expect(isDuration(DEFAULT_DURATION)).toBe(true)
    expect(DURATIONS.every(isDuration)).toBe(true)
    expect(isDuration(45)).toBe(false)
    expect(isDuration(0)).toBe(false)
  })

  it("turns a length into a number of words at 140 a minute", () => {
    expect(DURATIONS.map(wordsFor)).toEqual([70, 140, 280, 420, 700, 1120, 1400, 2100])
  })

  it("names a length", () => {
    expect(durationLabel(30)).toBe("30 sec")
    expect(durationLabel(300)).toBe("5 min")
    expect(durationLabel(90)).toBe("1 min 30 sec")
    expect(durationLabel(0)).toBe("0 sec")
  })

  it("says how long a number of words takes to say", () => {
    expect(spokenSeconds(700)).toBe(300)
    expect(spokenSeconds(0)).toBe(0)
  })
})

describe("citation marks", () => {
  const body = "Anger burns the one who holds it. [[p2]]\n\nAs the verse says, hatred never ends by hatred [[p1]] but by love.[[p2]]"

  it("lists the cited passages once each, in the order they appear", () => {
    expect(citedKeys(body)).toEqual(["p2", "p1"])
    expect(citedKeys("Nothing cited, not even [[note]] or [p1].")).toEqual([])
  })

  it("reads without them", () => {
    expect(withoutMarkers(body)).toBe("Anger burns the one who holds it.\n\nAs the verse says, hatred never ends by hatred but by love.")
  })

  it("gives the plain words, for pasting somewhere that does not read Markdown", () => {
    const script =
      "## Opening\n\nAnger **burns** the one who _holds_ it. [[p1]]\n\n---\n\n> Hatred never ends by hatred. [[p2]]\n\n2 * 3 is not emphasis, nor is snake_case_name."
    expect(plainText(script)).toBe(
      "Opening\n\nAnger burns the one who holds it.\n\nHatred never ends by hatred.\n\n2 * 3 is not emphasis, nor is snake_case_name.",
    )
  })

  it("keeps only the marks that are allowed", () => {
    expect(keepMarkers(body, (key) => key === "p1")).toBe(
      "Anger burns the one who holds it.\n\nAs the verse says, hatred never ends by hatred [[p1]] but by love.",
    )
    expect(keepMarkers(body, () => true)).toBe(body)
  })
})

describe("a source's link to WeBuddhist", () => {
  it("opens the reader at the passage's first segment, the edition's id as text_id", () => {
    expect(readerLink({ editionId: "BRDLwpwmbRLMQ9xUd0xI", segmentIds: ["seg 1", "seg2"] })).toBe(
      "https://webuddhist.com/chapter?text_id=BRDLwpwmbRLMQ9xUd0xI&segment_id=seg+1",
    )
  })

  it("opens the text when the passage names no segment", () => {
    expect(readerLink({ editionId: "e1", segmentIds: [] })).toBe("https://webuddhist.com/chapter?text_id=e1")
  })
})

describe("counting words", () => {
  it("counts words, not marks or Markdown", () => {
    expect(countWords("# On anger\n\n**Anger** burns the one who holds it. [[p1]]\n\n— a pause —")).toBe(11)
    expect(countWords("")).toBe(0)
    expect(countWords("[[p1]]")).toBe(0)
  })

  it("does not count a visual cue, which is not spoken", () => {
    expect(countWords("[Visual: a monk sweeping a courtyard at dawn, wide shot]\nAnger burns the one who holds it.")).toBe(7)
  })

  it("counts words in other writing that puts spaces between them", () => {
    expect(countWords("क्रोध उसी को जलाता है जो उसे पकड़े रहता है")).toBe(10)
  })

  it("does not pretend to count writing without spaces", () => {
    expect(countWords("ཁོང་ཁྲོ་ནི་མེ་དང་འདྲ་སྟེ། རང་ཉིད་སྲེག་པར་བྱེད།")).toBeNull()
    expect(countWords("怒りはそれを抱く者を焼く。怒りを手放すことが平和への道である。")).toBeNull()
  })
})

describe("tags", () => {
  it("makes one spelling of a tag", () => {
    expect(tidyTags(["  Loving   Kindness ", "#Anger", "anger", "# metta", ""])).toEqual(["loving kindness", "anger", "metta"])
  })

  it("keeps a tag to one line and a sensible length", () => {
    expect(tidyTags(["one,two\nthree"])).toEqual(["one two three"])
    const [long] = tidyTags(["x".repeat(80)])
    expect(long).toHaveLength(MAX_TAG_LENGTH)
  })

  it("keeps tags in any writing", () => {
    expect(tidyTags(["བྱམས་པ", "करुणा"])).toEqual(["བྱམས་པ", "करुणा"])
  })

  it("keeps no more than the limit", () => {
    expect(tidyTags(Array.from({ length: 20 }, (_, index) => `tag ${index}`))).toHaveLength(MAX_TAGS)
  })
})

describe("voices", () => {
  it("offers Gemini's voices by name, with a word on each, and knows one that is not on the list", () => {
    expect(VOICES.length).toBeGreaterThanOrEqual(6)
    expect(VOICES.every((voice) => voice.key === voice.label && voice.note.length > 0)).toBe(true)
    expect(isVoice(DEFAULT_VOICE)).toBe(true)
    expect(isVoice("Puck")).toBe(true)
    expect(isVoice("Marvin")).toBe(false)
    expect(isVoice("")).toBe(false)
  })
})

describe("scenes", () => {
  const script = [
    "## Opening",
    "[Visual: a monk sweeping a stone courtyard at dawn, wide shot, muted colours]\n[Audio: a single bell, then wind]\nSomeone cuts in front of you, and the heat **rises** before you have decided anything.",
    // The notes come in any order, and most scenes have no Text.
    "[Text: Patience]\n[Visual: close on hands resting on a wooden table]",
    'The verse says, "Hatred is never appeased by hatred in this world." [[p1]] Seven more words to make it longer.',
    "A paragraph that was given no cue at all.",
    "[Visual: an orphan cue at the end]",
  ].join("\n\n")

  it("reads the words without the cues", () => {
    expect(withoutCues(script)).toBe(
      [
        "## Opening",
        "Someone cuts in front of you, and the heat **rises** before you have decided anything.",
        'The verse says, "Hatred is never appeased by hatred in this world." [[p1]] Seven more words to make it longer.',
        "A paragraph that was given no cue at all.",
      ].join("\n\n"),
    )
    expect(plainText("[visual: lower case, spaced]  \n[AUDIO: loud]\nOnly these words.")).toBe("Only these words.")
  })

  it("is one scene per paragraph, each with its notes, its words and when it begins and ends", () => {
    const list = scenes(script)
    expect(
      list.map((scene) => [
        scene.index,
        scene.visual,
        scene.audio,
        scene.text,
        scene.words,
        scene.seconds,
        scene.startSeconds,
        scene.endSeconds,
      ]),
    ).toEqual([
      // The heading is carried into the first scene and counted with it.
      [1, "a monk sweeping a stone courtyard at dawn, wide shot, muted colours", "a single bell, then wind", null, 16, 7, 0, 7],
      [2, "close on hands resting on a wooden table", null, "Patience", 19, 8, 7, 15],
      [3, null, null, null, 9, 4, 15, 19],
    ])
    expect(list[0].narration).toBe("## Opening\n\nSomeone cuts in front of you, and the heat **rises** before you have decided anything.")
    // The marks stay with the words, for the sources.
    expect(list[1].narration).toContain("[[p1]]")
  })

  it("is the paragraphs alone when a script has no cues", () => {
    expect(scenes("One.\n\nTwo.").map((scene) => scene.visual)).toEqual([null, null])
    expect(scenes("")).toEqual([])
    // A cue with nothing to attach to is no scene.
    expect(scenes("[Visual: nothing follows]")).toEqual([])
  })

  it("has no times for writing without spaces", () => {
    const [scene] = scenes("[Visual: prayer flags in wind]\nཁོང་ཁྲོ་ནི་མེ་དང་འདྲ་སྟེ། རང་ཉིད་སྲེག་པར་བྱེད།")
    expect(scene).toMatchObject({ visual: "prayer flags in wind", words: null, seconds: null, startSeconds: null, endSeconds: null })
  })

  it("writes a time as minutes and seconds", () => {
    expect(timeLabel(0)).toBe("0:00")
    expect(timeLabel(74)).toBe("1:14")
    expect(timeLabel(725)).toBe("12:05")
  })

  it("lays the scenes out as a table to paste", () => {
    expect(scenesAsText("On anger", scenes(script))).toBe(
      [
        "On anger",
        "",
        "Scene\tStart\tEnd\tVisual\tAudio\tText\tWords",
        "1\t0:00\t0:07\ta monk sweeping a stone courtyard at dawn, wide shot, muted colours\ta single bell, then wind\t\tOpening Someone cuts in front of you, and the heat rises before you have decided anything.",
        '2\t0:07\t0:15\tclose on hands resting on a wooden table\t\tPatience\tThe verse says, "Hatred is never appeased by hatred in this world." Seven more words to make it longer.',
        "3\t0:15\t0:19\t\t\t\tA paragraph that was given no cue at all.",
      ].join("\n"),
    )
  })

  it("adds a column of pictures to the table when given them", () => {
    const table = scenesAsText("On anger", scenes(script), {
      pictures: ["https://bucket.example/1.png", null, "https://bucket.example/3.png"],
    })
    const lines = table.split("\n")
    expect(lines[2]).toBe("Scene\tStart\tEnd\tVisual\tAudio\tText\tWords\tPicture")
    expect(lines[3].endsWith("\thttps://bucket.example/1.png")).toBe(true)
    expect(lines[4].endsWith("longer.\t")).toBe(true)
    expect(lines[5].endsWith("\thttps://bucket.example/3.png")).toBe(true)
  })

  it("adds a column of the voice-over's clips after the pictures, when given them", () => {
    const sounds = [null, "https://bucket.example/2.wav", null]
    const both = scenesAsText("On anger", scenes(script), { pictures: ["https://bucket.example/1.png", null, null], sounds }).split("\n")
    expect(both[2]).toBe("Scene\tStart\tEnd\tVisual\tAudio\tText\tWords\tPicture\tVoice-over")
    expect(both[3].endsWith("\thttps://bucket.example/1.png\t")).toBe(true)
    expect(both[4].endsWith("longer.\t\thttps://bucket.example/2.wav")).toBe(true)
    const alone = scenesAsText("On anger", scenes(script), { sounds }).split("\n")
    expect(alone[2]).toBe("Scene\tStart\tEnd\tVisual\tAudio\tText\tWords\tVoice-over")
  })

  it("takes its times from the recorded voice-over once every scene has a clip, and from the words until then", () => {
    const counted = scenes(script)
    expect(counted.map((scene) => scene.measured)).toEqual([false, false, false])
    const measured = scenes(script, [1_500, 12_000, 2_250])
    expect(measured.map((scene) => [scene.startSeconds, scene.endSeconds, scene.measured])).toEqual([
      [0, 1.5, true],
      [1.5, 13.5, true],
      [13.5, 15.75, true],
    ])
    // The word count stays, for the length; the seconds are the recording's.
    expect(measured.map((scene) => scene.words)).toEqual(counted.map((scene) => scene.words))
    expect(scenesAsText("On anger", measured).split("\n")[4].startsWith("2\t0:02\t0:14\t")).toBe(true)
    // One scene without a clip, or with an empty one, and the words time them all.
    expect(scenes(script, [1_500, null, 2_250]).map((scene) => scene.measured)).toEqual([false, false, false])
    expect(scenes(script, [1_500, 0, 2_250]).map((scene) => scene.endSeconds)).toEqual(counted.map((scene) => scene.endSeconds))
    expect(scenes(script, []).map((scene) => scene.measured)).toEqual([false, false, false])
  })

  it("finds each scene's newest clip of its present words for the times", () => {
    const clips = [
      { sceneIndex: 1, status: "recorded", stale: false, durationMs: 4_000 },
      { sceneIndex: 1, status: "recorded", stale: false, durationMs: 3_000 },
      { sceneIndex: 2, status: "recorded", stale: true, durationMs: 2_000 },
      { sceneIndex: 3, status: "recording", stale: false, durationMs: null },
      { sceneIndex: 4, status: "failed", stale: false, durationMs: null },
      { sceneIndex: 5, status: "recorded", stale: false, durationMs: 1_000 },
    ]
    expect(measuredDurations(clips, 4)).toEqual([4_000, null, null, null])
    expect(measuredDurations([], 2)).toEqual([null, null])
  })

  it("finds the cast in a scene by name, in its direction or its words, whatever the case or the article", () => {
    const cast = [{ name: "The Fox" }, { name: "the henhouse" }, { name: "A bowl" }, { name: "  " }]
    const [first] = scenes("[Visual: the fox at the door of the HENHOUSE]\nIt looked in. [[p1]]")
    expect(castIn(first, cast).map((member) => member.name)).toEqual(["The Fox", "the henhouse"])
    const [second] = scenes("The bowl was empty.")
    expect(castIn(second, cast).map((member) => member.name)).toEqual(["A bowl"])
    const [third] = scenes("Nobody here.")
    expect(castIn(third, cast)).toEqual([])
  })
})

describe("a passage handed from the Library tool", () => {
  const passage = { textId: "BRDLwpwmbRLMQ9xUd0xI", editionId: "ed-1_a", segmentIds: ["s1", "s-2"] }

  it("goes into an address and comes back the same", () => {
    expect(encodePassageRef(passage)).toBe("BRDLwpwmbRLMQ9xUd0xI.ed-1_a.s1,s-2")
    expect(parsePassageRef(encodePassageRef(passage))).toEqual(passage)
  })

  it("is nothing when the address does not name one", () => {
    for (const value of [undefined, ["a.b.c"], "", "a.b", "a.b.c.d", "a..c", "a.b.", "a.b.c,,d", "a/b.c.d", "a.b.<script>"]) {
      expect(parsePassageRef(value)).toBeNull()
    }
    expect(parsePassageRef(`a.b.${Array.from({ length: 13 }, (_, index) => `s${index}`).join(",")}`)).toBeNull()
  })

  it("may come with a request to plan a story, and only by what it is in the library", () => {
    const asked = generateInput.parse({ stage: "brief", prompt: "a story", durationSeconds: 120, passage })
    expect(asked).toMatchObject({ passage })
    expect(generateInput.parse({ stage: "brief", prompt: "a story", durationSeconds: 120 })).not.toHaveProperty("passage")
    expect(() =>
      generateInput.parse({ stage: "brief", prompt: "a story", durationSeconds: 120, passage: { ...passage, segmentIds: [] } }),
    ).toThrow()
  })
})

describe("a citation to paste", () => {
  const source = {
    title: "The Dhammapada",
    reference: "1-5",
    text: "Hatred is never appeased by hatred.\n",
    editionId: "e1",
    segmentIds: ["s1"],
  }

  it("is the passage in quotes, where it is from, and the way to read it", () => {
    expect(citationText(source)).toBe(
      "“Hatred is never appeased by hatred.”\n— The Dhammapada, 1-5\nhttps://webuddhist.com/chapter?text_id=e1&segment_id=s1",
    )
  })

  it("names the text alone when the passage has no number", () => {
    expect(citationText({ ...source, reference: null })).toContain("\n— The Dhammapada\n")
  })
})

describe("a brief's beats", () => {
  const parts = { meaning: "m", character: "c", setting: "s", teaching: "t" }
  const story = { hook: "1", conflict: "2", journey: "3", turningPoint: "4", transformation: "5", lesson: "6" }
  const verse = { verse: "1", plainWords: "2", example: "3", return: "4" }

  it("are the six of a story when it names no skill, as every brief before skills does", () => {
    expect(briefSchema.safeParse({ ...parts, beats: story }).success).toBe(true)
    expect(briefSchema.safeParse({ ...parts, beats: verse }).success).toBe(false)
  })

  it("are the skill's own when it names one", () => {
    expect(briefSchema.safeParse({ ...parts, skill: "verse-explainer", beats: verse }).success).toBe(true)
    expect(briefSchema.safeParse({ ...parts, skill: "verse-explainer", beats: story }).success).toBe(false)
    expect(briefSchema.safeParse({ ...parts, skill: "verse-explainer", beats: { ...verse, extra: "5" } }).success).toBe(false)
  })

  it("belong to a skill the studio has", () => {
    expect(briefSchema.safeParse({ ...parts, skill: "no-such-skill", beats: story }).success).toBe(false)
  })

  it("are planned whole, every beat of the skill and none of another's", () => {
    for (const skill of [STORY, ...SKILLS]) {
      const beats = Object.fromEntries(skill.beats.map((beat) => [beat.key, "x"]))
      expect(planSchema(skill).safeParse({ ...parts, beats }).success).toBe(true)
      expect(briefSchema.safeParse({ ...parts, ...(skill === STORY ? {} : { skill: skill.id }), beats }).success).toBe(true)
      expect(planSchema(skill).safeParse({ ...parts, beats: { ...beats, [skill.beats[0].key]: "" } }).success).toBe(false)
    }
  })

  it("open at a length on the slider, each skill with a name of its own", () => {
    for (const skill of SKILLS) expect(isDuration(skill.durationSeconds)).toBe(true)
    expect(new Set(SKILLS.map((skill) => skill.id)).size).toBe(SKILLS.length)
    expect(skillFor("story")).toBe(STORY)
    expect(skillFor(undefined)).toBe(STORY)
    expect(skillFor("nothing")).toBeNull()
  })
})
