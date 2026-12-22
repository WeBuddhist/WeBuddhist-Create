import { describe, expect, it } from "vitest"

import { clipCues, cueAt, cuesOf, layout, MAX_CUE_WIDTH, tidyEdits, widthOf } from "@/lib/clipper/captions"
import { sentences, type Word } from "@/lib/clipper/rules"

/* Captions on fixed lists of words: no browser, no canvas. A word lasts
   300 ms and the next begins 100 ms after it ends, unless the test says
   otherwise. A letter is 10 wide wherever text is measured. */

/** Words from a line of text, one after another from `from`. A "/1500" after a word is the pause that follows it. */
function spoken(text: string, from = 0): Word[] {
  let at = from
  return text.split(/\s+/).map((token) => {
    const [word, pause] = token.split("/")
    const made = { text: word, start: at, end: at + 300 }
    at += 300 + (pause ? Number(pause) : 100)
    return made
  })
}

/** Words written without a space between them (Tibetan, Chinese), one after another. */
const joined = (pieces: string[]): Word[] =>
  pieces.map((text, at) => ({ text, start: at * 400, end: at * 400 + 300, ...(at < pieces.length - 1 ? { joined: true as const } : {}) }))

const cuesFor = (words: Word[]) => cuesOf(words, sentences(words))
const measure = (text: string) => [...text].length * 10

describe("cutting a talk into captions", () => {
  it("keeps a short sentence whole", () => {
    const cues = cuesFor(spoken("Patience is not waiting. It is a practice."))
    expect(cues.map((cue) => cue.text)).toEqual(["Patience is not waiting.", "It is a practice."])
    expect(cues[0]).toMatchObject({ key: 0, start: 0, end: 1500 })
    expect(cues[1]).toMatchObject({ key: 4, start: 1600 })
  })

  it("splits a long sentence into pieces of about the same width, none wider than a caption may be", () => {
    const cues = cuesFor(spoken("It is what we do while the anger is still there, before it has found anything to say for itself."))
    expect(cues.map((cue) => cue.text)).toEqual([
      "It is what we do while the anger",
      "is still there, before it has found",
      "anything to say for itself.",
    ])
    for (const cue of cues) expect(widthOf(cue.text)).toBeLessThanOrEqual(MAX_CUE_WIDTH)
  })

  it("never runs a caption over two sentences, so a caption is the same in whichever clip it falls", () => {
    const words = spoken("One. Two. Three is a longer sentence than the two before it were. Four.")
    const all = cuesFor(words)
    expect(all.map((cue) => cue.text)).toEqual(["One.", "Two.", "Three is a longer sentence", "than the two before it were.", "Four."])
    // Each key is the place of the caption's first word in the talk.
    expect(all.map((cue) => words[cue.key].text)).toEqual(["One.", "Two.", "Three", "than", "Four."])
  })

  it("ends a caption at a pause", () => {
    const cues = cuesFor(spoken("We breathe/1500 and then we answer."))
    expect(cues.map((cue) => cue.text)).toEqual(["We breathe", "and then we answer."])
  })

  it("does not leave a short last word as a caption by itself", () => {
    const cues = cuesFor(spoken("The practice of patience begins long before we need it."))
    expect(cues.at(-1)!.text.split(" ").length).toBeGreaterThan(1)
    expect(cues.map((cue) => cue.text).join(" ")).toBe("The practice of patience begins long before we need it.")
  })

  it("writes joined words without spaces, and counts stacked marks as no width and Chinese letters as two", () => {
    const tibetan = cuesFor(joined("བཟོད་ པ་ ནི་ སྒུག་ པ་ དང་ མི་ འདྲ།".split(" ")))
    expect(tibetan.map((cue) => cue.text)).toEqual(["བཟོད་པ་ནི་སྒུག་པ་དང་མི་འདྲ།"])
    expect(widthOf("སྒུག་")).toBe(3)
    expect(widthOf("忍耐")).toBe(4)

    const chinese = cuesFor(joined([..."它是我们在愤怒还在的时候所做的事情在它开口说话之前。"]))
    expect(chinese.length).toBe(2)
    for (const cue of chinese) expect(widthOf(cue.text)).toBeLessThanOrEqual(MAX_CUE_WIDTH)
  })
})

describe("the captions of one clip", () => {
  const words = spoken("One two three./1000 Four five six. Seven eight nine./3000 Ten eleven twelve.")
  const cues = cuesFor(words)
  // The clip is the second and third sentences.
  const clip = { startMs: cues[1].start, endMs: cues[2].end }

  it("are the ones said inside it, timed from its start", () => {
    const shown = clipCues(cues, clip)
    expect(shown.map((cue) => cue.text)).toEqual(["Four five six.", "Seven eight nine."])
    expect(shown[0].startMs).toBe(0)
    // The first runs on to the second, which begins at once; the last stays a moment and never past the clip's end.
    expect(shown[0].endMs).toBe(shown[1].startMs)
    expect(shown[1].endMs).toBe(clip.endMs - clip.startMs)
  })

  it("stay a moment after a caption that a silence follows, and no longer", () => {
    const shown = clipCues(cues, { startMs: 0, endMs: cues[1].end })
    expect(shown[0].endMs).toBe(cues[0].end + 300)
    expect(shown[1].startMs).toBe(cues[1].start)
  })

  it("carry the creator's words where a line was put right, and nothing where it was emptied", () => {
    const shown = clipCues(cues, clip, { [cues[1].key]: "Four, five, six.", [cues[2].key]: "" })
    expect(shown.map((cue) => cue.text)).toEqual(["Four, five, six.", ""])
    expect(cueAt(shown, 100)?.text).toBe("Four, five, six.")
    expect(cueAt(shown, shown[1].startMs + 100)).toBeNull()
  })

  it("show one at a time, and none in a silence", () => {
    const shown = clipCues(cues, { startMs: 0, endMs: cues[3].end })
    expect(cueAt(shown, 0)?.text).toBe("One two three.")
    expect(cueAt(shown, shown[0].endMs)).toBeNull()
    expect(cueAt(shown, shown[2].endMs + 1000)).toBeNull()
    expect(cueAt(shown, shown[3].startMs)?.text).toBe("Ten eleven twelve.")
    expect(cueAt(shown, -5)).toBeNull()
    expect(cueAt([], 100)).toBeNull()
  })
})

describe("keeping a creator's corrections", () => {
  const cues = cuesFor(spoken("Shanti dava said this. And then that."))

  it("keeps what differs from what was heard, tidied to one line", () => {
    expect(tidyEdits(cues, { 0: "  Shantideva   said\nthis. " })).toEqual({ 0: "Shantideva said this." })
    expect(tidyEdits(cues, { 0: "x".repeat(400) })[0]).toHaveLength(90)
    expect(tidyEdits(cues, { 4: "" })).toEqual({ 4: "" })
  })

  it("drops a line typed back to what was heard, and one the talk does not have", () => {
    expect(tidyEdits(cues, { 0: "Shanti dava said this.", 2: "Not a line", 99: "Nor this" })).toEqual({})
  })
})

describe("setting a caption in lines", () => {
  it("leaves on one line what fits on one", () => {
    expect(layout("Patience is not waiting.", measure, 300)).toEqual({ lines: ["Patience is not waiting."], scale: 1 })
    expect(layout("   ", measure, 300)).toEqual({ lines: [], scale: 1 })
  })

  it("breaks into lines as even as the words allow", () => {
    expect(layout("Patience is not the same as waiting.", measure, 250).lines).toEqual(["Patience is not the", "same as waiting."])
    expect(layout("one two three four five six seven eight nine", measure, 160).lines).toEqual([
      "one two three",
      "four five six",
      "seven eight nine",
    ])
  })

  it("makes the letters smaller when three lines are not enough", () => {
    const set = layout("one two three four five six seven eight nine", measure, 80)
    expect(set.lines).toHaveLength(3)
    expect(set.scale).toBeCloseTo(80 / 160)
    // One word too long for a line: it cannot be broken, only shrunk.
    expect(layout("Bodhisattvacharyavatara", measure, 115)).toEqual({ lines: ["Bodhisattvacharyavatara"], scale: 0.5 })
  })

  it("breaks Tibetan after a tsheg and Chinese between letters, and begins no line with a stop", () => {
    const tibetan = layout("ཁོང་ཁྲོ་ད་དུང་ཡོད་པའི་སྐབས་སུ།", measure, 180)
    expect(tibetan.lines.join("")).toBe("ཁོང་ཁྲོ་ད་དུང་ཡོད་པའི་སྐབས་སུ།")
    expect(tibetan.lines.length).toBe(2)
    for (const line of tibetan.lines) expect(line).toMatch(/[་།]$/)

    const chinese = layout("忍耐不等。等待也不", measure, 50)
    expect(chinese.lines).toEqual(["忍耐不等。", "等待也不"])
  })
})
