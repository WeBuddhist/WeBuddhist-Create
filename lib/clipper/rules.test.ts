import { describe, expect, it } from "vitest"

import {
  checkPicks,
  clipFilename,
  clock,
  cropWindow,
  cutFor,
  cutOfSentences,
  lengthLabel,
  moveEdge,
  refusalForClip,
  refusalForSource,
  renderPlan,
  sameMade,
  sections,
  sentences,
  span,
  type Made,
  type Word,
} from "@/lib/clipper/rules"

/* The Clipper's arithmetic on fixed lists of words: no service, no
   database. A word here lasts 300 ms and the next begins 100 ms after it
   ends, unless the test says otherwise. */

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

/** `count` sentences of `each` words, numbered in their text. */
const talk = (count: number, each = 10) =>
  spoken(
    Array.from({ length: count }, (_, sentence) =>
      Array.from({ length: each }, (_, word) => (word === each - 1 ? `s${sentence + 1}.` : "word")).join(" "),
    ).join(" "),
  )

describe("splitting words into sentences", () => {
  it("ends a sentence at a stop, and numbers them from 1", () => {
    const words = spoken("Patience is not waiting. When anger rises, we breathe! Does it pass? It does.")
    const found = sentences(words)
    expect(found.map((sentence) => sentence.text)).toEqual([
      "Patience is not waiting.",
      "When anger rises, we breathe!",
      "Does it pass?",
      "It does.",
    ])
    expect(found.map((sentence) => sentence.number)).toEqual([1, 2, 3, 4])
    expect(found[1]).toMatchObject({ first: 4, last: 8, start: words[4].start, end: words[8].end })
  })

  it("does not end one at a title, or inside a quotation's closing mark", () => {
    const found = sentences(spoken('Ven. Thubten said, "Rest." Then he left.'))
    expect(found.map((sentence) => sentence.text)).toEqual(['Ven. Thubten said, "Rest."', "Then he left."])
  })

  it("knows the stops of Tibetan, Hindi and Chinese, and joins words written without spaces", () => {
    const tibetan: Word[] = [
      { text: "བཟོད་པ་", start: 0, end: 400, joined: true },
      { text: "ནི་", start: 400, end: 600, joined: true },
      { text: "གལ་ཆེ།", start: 600, end: 1200 },
      { text: "སེམས་", start: 1300, end: 1700, joined: true },
      { text: "ལ་ལྟོས།", start: 1700, end: 2300 },
    ]
    expect(sentences(tibetan).map((sentence) => sentence.text)).toEqual(["བཟོད་པ་ནི་གལ་ཆེ།", "སེམས་ལ་ལྟོས།"])
    expect(sentences(spoken("धैर्य प्रतीक्षा नहीं है। मन को देखो।")).length).toBe(2)
    expect(sentences(spoken("忍耐不是等待。 看着心。")).length).toBe(2)
  })

  it("splits a run with no stop where the speaker paused longest, even when word ends are stretched over the pause", () => {
    // Sixty seconds without a stop. The transcriber gave each word's end as the next word's start.
    const words: Word[] = Array.from({ length: 120 }, (_, at) => ({ text: "word", start: at * 500, end: (at + 1) * 500 }))
    // A two-second pause after the 40th word and a one-second pause after the 80th.
    for (let at = 40; at < 120; at++) words[at] = { ...words[at], start: words[at].start + 2000, end: words[at].end + 2000 }
    for (let at = 80; at < 120; at++) words[at] = { ...words[at], start: words[at].start + 1000, end: words[at].end + 1000 }
    words[39].end = words[40].start
    words[79].end = words[80].start
    const found = sentences(words)
    expect(found.map((sentence) => [sentence.first, sentence.last])).toEqual([
      [0, 39],
      [40, 79],
      [80, 119],
    ])
  })

  it("halves a run in which the speaker never paused, and never splits off single words", () => {
    const words: Word[] = Array.from({ length: 120 }, (_, at) => ({ text: "word", start: at * 500, end: (at + 1) * 500 }))
    const found = sentences(words)
    expect(found.map((sentence) => [sentence.first, sentence.last])).toEqual([
      [0, 29],
      [30, 59],
      [60, 89],
      [90, 119],
    ])
  })

  it("makes one sentence of words with no stop at all, and none of no words", () => {
    expect(sentences(spoken("om mani padme hum")).map((sentence) => sentence.text)).toEqual(["om mani padme hum"])
    expect(sentences([])).toEqual([])
  })
})

describe("placing a cut", () => {
  it("leaves a little air on each side where the talk has it", () => {
    const words = spoken("Before./2000 The clip starts here and ends here./2000 After.")
    expect(cutFor(words, 1, 8)).toEqual({ startMs: words[1].start - 150, endMs: words[8].end + 250 })
  })

  it("never cuts into the word before or the word after", () => {
    const words = spoken("Before. The clip. After.")
    const cut = cutFor(words, 1, 2)
    expect(cut.startMs).toBe(words[0].end)
    expect(cut.endMs).toBe(words[3].start)
  })

  it("starts at nought for the first word, and adds air after the last", () => {
    const words = spoken("One two three.", 50)
    expect(cutFor(words, 0, 2)).toEqual({ startMs: 0, endMs: words[2].end + 250 })
  })

  it("finds again the sentences a clip was cut from", () => {
    const words = talk(8)
    const all = sentences(words)
    const cut = cutOfSentences(words, all, 3, 5)
    expect(span(all, cut)).toEqual({ first: 3, last: 5 })
    expect(span(all, { startMs: 0, endMs: 10 })).toBeNull()
  })
})

describe("moving an end by a sentence", () => {
  const words = talk(8)
  const all = sentences(words)
  const cut = cutOfSentences(words, all, 3, 5)

  it("takes the start back, or the end on, by one sentence", () => {
    expect(span(all, moveEdge(words, all, cut, "start", "earlier")!)).toEqual({ first: 2, last: 5 })
    expect(span(all, moveEdge(words, all, cut, "start", "later")!)).toEqual({ first: 4, last: 5 })
    expect(span(all, moveEdge(words, all, cut, "end", "later")!)).toEqual({ first: 3, last: 6 })
    expect(span(all, moveEdge(words, all, cut, "end", "earlier")!)).toEqual({ first: 3, last: 4 })
  })

  it("has nowhere to go past the talk's ends, or past the clip's other end", () => {
    expect(moveEdge(words, all, cutOfSentences(words, all, 1, 2), "start", "earlier")).toBeNull()
    expect(moveEdge(words, all, cutOfSentences(words, all, 7, 8), "end", "later")).toBeNull()
    expect(moveEdge(words, all, cutOfSentences(words, all, 4, 4), "start", "later")).toBeNull()
  })
})

describe("checking what the AI picked", () => {
  // Each sentence is ten words: four seconds.
  const words = talk(60)
  const all = sentences(words)
  const check = (picks: Parameters<typeof checkPicks>[2], longestMs = 90_000) => checkPicks(words, all, picks, { longestMs })
  const pick = (first: number, last: number, title = "A title") => ({ first, last, title, reason: "It stands alone." })

  it("turns sentence numbers into times from the words", () => {
    const [kept] = check([pick(11, 20)])
    expect(kept).toMatchObject({ first: 11, last: 20, title: "A title", reason: "It stands alone." })
    expect(kept.startMs).toBe(all[10].start - 100)
    expect(kept.endMs).toBe(all[20].start)
  })

  it("drops a pick that names a sentence that is not there, runs backwards, or has no title", () => {
    expect(check([pick(0, 9), pick(55, 61), pick(30, 20), pick(1.5, 10), pick(11, 20, "  ")])).toEqual([])
  })

  it("grows a pick that is too short by whole sentences, forwards and then back", () => {
    expect(check([pick(11, 12)])[0]).toMatchObject({ first: 11, last: 18 })
    expect(check([pick(59, 60)])[0]).toMatchObject({ first: 53, last: 60 })
  })

  it("lets a pick run a tenth over, and takes the last sentences off one that runs further", () => {
    // 24 sentences: 96 seconds, inside a tenth over 90.
    expect(check([pick(1, 24)])[0]).toMatchObject({ first: 1, last: 24 })
    // 30 sentences: 120 seconds. Cut back to 90 or under.
    const [trimmed] = check([pick(1, 30)])
    expect(trimmed).toMatchObject({ first: 1, last: 22 })
    expect(trimmed.endMs - trimmed.startMs).toBeLessThanOrEqual(90_000)
    // Three minutes was asked for: it stays whole.
    expect(check([pick(1, 30)], 180_000)[0]).toMatchObject({ first: 1, last: 30 })
  })

  it("keeps the earlier of two that mostly cover the same stretch, and both of two that only touch", () => {
    expect(check([pick(11, 20, "First"), pick(13, 22, "Second")]).map((kept) => kept.title)).toEqual(["First"])
    expect(check([pick(11, 20, "First"), pick(18, 27, "Second")]).map((kept) => kept.title)).toEqual(["First", "Second"])
  })

  it("keeps no more than it was asked to, in the order given", () => {
    const many = Array.from({ length: 6 }, (_, at) => pick(at * 10 + 1, at * 10 + 9, `Clip ${at + 1}`))
    expect(checkPicks(words, all, many, { longestMs: 90_000, keep: 3 }).map((kept) => kept.title)).toEqual(["Clip 1", "Clip 2", "Clip 3"])
  })

  it("tidies the words it keeps", () => {
    const [kept] = check([{ first: 11, last: 20, title: "  On   patience\n", reason: "x".repeat(900) }])
    expect(kept.title).toBe("On patience")
    expect(kept.reason).toHaveLength(400)
  })
})

describe("reading a long talk in sections", () => {
  it("reads a short talk in one go", () => {
    expect(sections(sentences(talk(100)))).toEqual([{ first: 1, last: 100 }])
  })

  it("reads an hour in ten-minute sections that overlap by a minute, and leaves nothing out", () => {
    // 900 sentences of four seconds: an hour.
    const all = sentences(talk(900))
    const found = sections(all)
    expect(found.length).toBe(7)
    expect(found[0].first).toBe(1)
    expect(found[found.length - 1].last).toBe(900)
    for (let at = 1; at < found.length; at++) {
      const overlap = all[found[at - 1].last - 1].end - all[found[at].first - 1].start
      expect(overlap).toBeGreaterThan(50_000)
      expect(overlap).toBeLessThan(70_000)
    }
  })

  it("has no sections for no sentences", () => {
    expect(sections([])).toEqual([])
  })
})

describe("words for the page", () => {
  it("writes a place in the talk and a length", () => {
    expect(clock(221_400)).toBe("3:41")
    expect(clock(3_727_000)).toBe("1:02:07")
    expect(lengthLabel(45_400)).toBe("45 sec")
    expect(lengthLabel(80_000)).toBe("1 min 20 sec")
  })

  it("says why a clip or a video cannot be taken", () => {
    expect(refusalForClip({ startMs: 0, endMs: 4_000 })).toContain("at least 5 seconds")
    expect(refusalForClip({ startMs: 0, endMs: 181_000 })).toContain("at most 3 minutes")
    expect(refusalForClip({ startMs: 0, endMs: 60_000 })).toBeNull()

    expect(refusalForSource({ type: "video/webm", size: 10 })).toContain("MP4 and MOV")
    expect(refusalForSource({ type: "video/mp4", size: 4_200_000_000 })).toContain("up to 4 GB; this one is 4.2 GB")
    expect(refusalForSource({ type: "video/mp4", size: 10 }, 80 * 60_000)).toContain("75 minutes long; this one runs 80")
    expect(refusalForSource({ type: "video/quicktime", size: 10 }, 60 * 60_000)).toBeNull()
  })
})

describe("the job of making a clip", () => {
  const made = (over: Partial<Made> = {}): Made => ({ startMs: 61_000, endMs: 124_500, shape: "upright-crop", focus: 50, ...over })
  const hd = { width: 1920, height: 1080 }
  const uhd = { width: 3840, height: 2160 }

  it("cuts between the clip's two times", () => {
    expect(renderPlan(made(), hd)).toMatchObject({ startSeconds: 61, endSeconds: 124.5 })
  })

  it("keeps an upright window of a wide picture, placed by the focus", () => {
    expect(cropWindow(hd, 50)).toEqual({ left: 656, top: 0, width: 608, height: 1080 })
    expect(cropWindow(hd, 0).left).toBe(0)
    expect(cropWindow(hd, 100).left).toBe(1920 - 608)
    // Out of range or not a number: the nearest edge, or the middle.
    expect(cropWindow(hd, 140).left).toBe(1920 - 608)
    expect(cropWindow(hd, Number.NaN).left).toBe(656)
  })

  it("cuts the top and bottom evenly off a picture already narrower than upright", () => {
    expect(cropWindow({ width: 1080, height: 2340 }, 0)).toEqual({ left: 0, top: 210, width: 1080, height: 1920 })
  })

  it("widens the window by the spread, as far as the whole picture", () => {
    expect(cropWindow(hd, 50, 0)).toEqual(cropWindow(hd, 50))
    expect(cropWindow(hd, 50, 50)).toEqual({ left: 328, top: 0, width: 1264, height: 1080 })
    // Still placed by the focus, within what room is left.
    expect(cropWindow(hd, 0, 50).left).toBe(0)
    expect(cropWindow(hd, 100, 50).left).toBe(1920 - 1264)
    expect(cropWindow(hd, 20, 100)).toEqual({ left: 0, top: 0, width: 1920, height: 1080 })
    // Out of range or not a number: the nearest end, or not widened. A picture of an odd width is never asked for more than it has.
    expect(cropWindow(hd, 50, 140).width).toBe(1920)
    expect(cropWindow(hd, 50, Number.NaN).width).toBe(608)
    expect(cropWindow({ width: 853, height: 480 }, 50, 100).width).toBe(853)
    // A picture narrower than upright has nothing to widen into.
    expect(cropWindow({ width: 1080, height: 2340 }, 0, 100)).toEqual(cropWindow({ width: 1080, height: 2340 }, 0))
  })

  it("sets a widened window on a backdrop, in an upright clip of the same size", () => {
    expect(renderPlan(made({ spread: 50 }), hd)).toMatchObject({
      width: 720,
      height: 1280,
      crop: { left: 328, top: 0, width: 1264, height: 1080 },
      backdrop: true,
    })
    expect(renderPlan(made({ spread: 0 }), hd)).toMatchObject({ crop: { width: 608 }, backdrop: false })
    expect(renderPlan(made({ spread: 100 }), { width: 1080, height: 2340 })).toMatchObject({ backdrop: false })
    // The other shapes take no notice of it.
    expect(renderPlan(made({ shape: "wide", spread: 50 }), hd)).toMatchObject({ crop: null, backdrop: false })
    expect(renderPlan(made({ shape: "upright-blur", spread: 50 }), hd)).toMatchObject({ crop: null, backdrop: true })
  })

  it("makes an upright clip 9 by 16, no smaller than 720 by 1280 and no larger than 1080 by 1920", () => {
    expect(renderPlan(made(), hd)).toMatchObject({ width: 720, height: 1280, backdrop: false })
    expect(renderPlan(made(), uhd)).toMatchObject({ width: 1080, height: 1920, crop: { width: 1216, height: 2160 } })
    expect(renderPlan(made(), { width: 1280, height: 720 })).toMatchObject({ width: 720, height: 1280 })
  })

  it("sets the whole picture on a backdrop when asked, and crops nothing", () => {
    expect(renderPlan(made({ shape: "upright-blur" }), hd)).toMatchObject({ width: 1080, height: 1920, crop: null, backdrop: true })
    expect(renderPlan(made({ shape: "upright-blur" }), { width: 1280, height: 720 })).toMatchObject({ width: 720, height: 1280 })
  })

  it("leaves a wide clip as filmed, made smaller only when it is larger than 1920 across", () => {
    expect(renderPlan(made({ shape: "wide" }), hd)).toMatchObject({ width: 1920, height: 1080, crop: null, backdrop: false })
    expect(renderPlan(made({ shape: "wide" }), uhd)).toMatchObject({ width: 1920, height: 1080 })
    expect(renderPlan(made({ shape: "wide" }), { width: 853, height: 480 })).toMatchObject({ width: 854, height: 480 })
    // A phone's upright video stays upright.
    expect(renderPlan(made({ shape: "wide" }), { width: 2160, height: 3840 })).toMatchObject({ width: 1080, height: 1920 })
  })

  it("asks for more bits for a larger picture", () => {
    expect(renderPlan(made(), uhd).videoBitrate).toBeGreaterThan(renderPlan(made(), hd).videoBitrate)
    expect(renderPlan(made(), uhd).videoBitrate).toBe(1080 * 1920 * 3)
  })

  it("knows a made clip from one changed since", () => {
    expect(sameMade(made(), made())).toBe(true)
    expect(sameMade(made(), made({ endMs: 130_000 }))).toBe(false)
    expect(sameMade(made(), made({ focus: 55 }))).toBe(false)
    expect(sameMade(made(), made({ shape: "wide" }))).toBe(false)
    // The focus means nothing to a shape that does not crop.
    expect(sameMade(made({ shape: "wide", focus: 10 }), made({ shape: "wide", focus: 90 }))).toBe(true)
    // Nor does the spread; and a clip made before windows could be widened was made with none.
    expect(sameMade(made(), made({ spread: 30 }))).toBe(false)
    expect(sameMade(made({ spread: 30 }), made({ spread: 30 }))).toBe(true)
    expect(sameMade(made(), made({ spread: 0 }))).toBe(true)
    expect(sameMade(made({ shape: "wide", spread: 10 }), made({ shape: "wide" }))).toBe(true)
  })

  it("counts a clip's captions as part of what it was made from", () => {
    // Without captions, whether that is said as null or not said at all (a clip made before there were any).
    expect(sameMade(made(), made({ captions: null }))).toBe(true)
    expect(sameMade(made({ captions: null }), made({ captions: {} }))).toBe(false)
    expect(sameMade(made({ captions: {} }), made({ captions: {} }))).toBe(true)
    expect(sameMade(made({ captions: { 12: "Shantideva" } }), made({ captions: { 12: "Shantideva" } }))).toBe(true)
    expect(sameMade(made({ captions: { 12: "Shantideva" } }), made({ captions: { 12: "Shanti deva" } }))).toBe(false)
    expect(sameMade(made({ captions: { 12: "Shantideva" } }), made({ captions: {} }))).toBe(false)
  })

  it("plans captions only for a clip that has words to show, in the lower part of an upright clip and at the foot of a wide one", () => {
    const cues = [{ key: 0, startMs: 0, endMs: 2000, text: "Patience is not waiting." }]
    expect(renderPlan(made(), hd).captions).toBeNull()
    expect(renderPlan(made(), hd, []).captions).toBeNull()
    expect(renderPlan(made(), hd, [{ ...cues[0], text: "" }]).captions).toBeNull()
    // 720 by 1280: the middle of the lines at 72% of the height, clear of what the networks draw at the bottom.
    expect(renderPlan(made(), hd, cues).captions).toEqual({ cues, fontSize: 42, maxWidth: 619, anchor: "middle", y: 922 })
    expect(renderPlan(made({ shape: "wide" }), hd, cues).captions).toEqual({
      cues,
      fontSize: 63,
      maxWidth: 1344,
      anchor: "bottom",
      y: 1004,
    })
  })

  it("names the file after the clip", () => {
    expect(clipFilename("Patience is not waiting.")).toBe("Patience is not waiting.mp4")
    expect(clipFilename('What is "mind"? / part 1')).toBe("What is mind part 1.mp4")
    expect(clipFilename("བཟོད་པ།")).toBe("བཟོད་པ།.mp4")
    expect(clipFilename(" ... ")).toBe("clip.mp4")
  })
})
