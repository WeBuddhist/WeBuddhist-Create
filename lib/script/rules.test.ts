import { describe, expect, it } from "vitest"

import {
  citedKeys,
  countWords,
  DEFAULT_DURATION,
  durationLabel,
  DURATIONS,
  isDuration,
  keepMarkers,
  MAX_TAG_LENGTH,
  MAX_TAGS,
  quoteCheck,
  spokenSeconds,
  tidyTags,
  plainText,
  withoutMarkers,
  wordsFor,
} from "@/lib/script/rules"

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

describe("counting words", () => {
  it("counts words, not marks or Markdown", () => {
    expect(countWords("# On anger\n\n**Anger** burns the one who holds it. [[p1]]\n\n— a pause —")).toBe(11)
    expect(countWords("")).toBe(0)
    expect(countWords("[[p1]]")).toBe(0)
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

describe("checking a quotation against its passage", () => {
  const source = {
    key: "p1",
    text: "Hatred is never appeased by hatred in this world;\nBy non-hatred alone is hatred appeased.\nThis is a law eternal.",
  }

  it("knows a quotation that is in the passage word for word", () => {
    expect(quoteCheck("The Dhammapada says, “Hatred is never appeased by hatred in this world.” [[p1]]", source)).toBe("verbatim")
    // Capitals, punctuation and the line breaks of verse do not count.
    expect(quoteCheck('"hatred is never appeased by hatred in this world, by non-hatred alone is hatred appeased" [[p1]]', source)).toBe(
      "verbatim",
    )
  })

  it("checks a quotation cut with an ellipsis piece by piece", () => {
    expect(quoteCheck("“Hatred is never appeased by hatred … This is a law eternal.” [[p1]]", source)).toBe("verbatim")
    expect(quoteCheck("“Hatred is never appeased by hatred ... this is the eternal law.” [[p1]]", source)).toBe("differs")
  })

  it("knows a quotation that was reworded", () => {
    expect(quoteCheck("The Buddha said, “Hatred never ends through hatred in this world.” [[p1]]", source)).toBe("differs")
    // Part of a word is not the word.
    expect(quoteCheck("“never appeased by hat” [[p1]]", source)).toBe("differs")
  })

  it("says so when the passage is drawn on and not quoted", () => {
    expect(quoteCheck("The Dhammapada teaches that hatred does not end hatred. [[p1]]", source)).toBe("none")
    expect(quoteCheck("A title in quotes, “Anger”, is not a quotation. [[p1]]", source)).toBe("none")
    expect(quoteCheck("Nothing cites it here.", source)).toBe("none")
  })

  it("reads only the words that lead up to that passage's mark", () => {
    const body =
      "“Conquer anger with non-anger.” [[p2]] And then, “Hatred is never appeased by hatred in this world.” [[p1]]\n\n“Something else entirely, said later.” [[p2]]"
    expect(quoteCheck(body, source)).toBe("verbatim")
    expect(quoteCheck(body, { key: "p2", text: "Conquer anger with non-anger." })).toBe("differs")
  })
})
