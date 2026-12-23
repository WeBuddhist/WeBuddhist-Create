import { describe, expect, it } from "vitest"

import { issueText } from "@/components/publish/issue-text"
import { allRules } from "@/lib/publish/registry"
import {
  countGraphemes,
  noMedia,
  validateCommon,
  type DraftForNetwork,
  type DraftMedia,
  type Issue,
  type NetworkRules,
} from "@/lib/publish/types"
import { english, translator } from "@/tests/messages"

/* The rules write what is wrong with a draft in English (lib/publish); the
   composer says it in the page's language from the issue's code. These
   hold the English messages to the rules' own sentences, word for word,
   for every network: a creator reading English sees what the rules wrote,
   and a number that changes in the rules shows up here. */

const image = (over: Partial<DraftMedia> = {}): DraftMedia => ({
  kind: "image",
  mime: "image/jpeg",
  bytes: 200_000,
  width: 1080,
  height: 1080,
  durationMs: null,
  ...over,
})
const video = (over: Partial<DraftMedia> = {}): DraftMedia => ({
  kind: "video",
  mime: "video/mp4",
  bytes: 5_000_000,
  width: 1920,
  height: 1080,
  durationMs: 30_000,
  ...over,
})
const draft = (over: Partial<DraftForNetwork> = {}): DraftForNetwork => ({ body: "A few words.", media: [], options: {}, ...over })
const many = <T>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, index) => make(index))

/* A network no real one is like yet: it must have words, and takes one
   picture and no video. The rules every network shares can say so
   (validateCommon), so those sentences are held too. */
const wordsAndAPicture: NetworkRules = {
  ...allRules[0],
  id: "words-and-a-picture",
  name: "Words and a Picture",
  textRequired: true,
  countText: countGraphemes,
  media: { ...noMedia, maxImages: 1, imageMimes: ["image/jpeg"], maxImageBytes: 1_000_000 },
  options: [],
  validate: (written) => validateCommon(wordsAndAPicture, written),
}
const networks = [...allRules, wordsAndAPicture]

/** Drafts that between them break every rule a network has. */
function drafts(rules: NetworkRules): DraftForNetwork[] {
  const { media } = rules
  const one = media.maxVideos > 0 && media.maxImages === 0 ? [video()] : media.maxImages > 0 ? [image()] : []
  return [
    draft({ body: "" }),
    draft({ body: "", media: one }),
    draft(),
    draft({ body: "x".repeat(rules.maxChars + 1234), media: one }),
    draft({ media: many(media.maxImages + 1, () => image()) }),
    draft({ media: many(media.maxVideos + 1, () => video()) }),
    draft({ media: [image(), video()] }),
    draft({ media: [image({ mime: "image/tiff" })] }),
    draft({ media: [image({ bytes: media.maxImageBytes + 3_000_000 })] }),
    draft({ media: [image({ width: 100, height: 1000 })] }),
    draft({ media: [video({ mime: "video/x-msvideo" })] }),
    draft({ media: [video({ bytes: media.maxVideoBytes + 3_000_000 })] }),
    draft({ media: [video({ durationMs: ((media.maxVideoSeconds ?? 0) + 60) * 1000 })] }),
    draft({ media: [video({ durationMs: 1000 })] }),
    draft({ body: many(31, (index) => `#tag${index}`).join(" "), media: one }),
    draft({ body: many(21, (index) => `@person${index}`).join(" "), media: one }),
    draft({ body: many(6, (index) => `https://example.com/${index}`).join(" "), media: one }),
    draft({ body: "1 < 2 > 0", media: one, options: { title: "a <b> c" } }),
    draft({ media: one, options: { title: "t".repeat(5000) } }),
  ]
}

describe("issueText", () => {
  const t = translator("publish")
  const seen = new Set<string>()
  const untranslated = new Set<string>()

  it.each(networks.map((rules) => [rules.name, rules] as const))("%s: English is the rules' own sentence", (_name, rules) => {
    let checked = 0
    for (const written of drafts(rules)) {
      for (const issue of rules.validate(written)) {
        seen.add(issue.code)
        if (!t.has(`issues.${issue.code}` as never)) untranslated.add(issue.code)
        expect(issueText(t, issue, rules, written.body), `${rules.id} ${issue.code}`).toBe(issue.message)
        checked += 1
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it("every message was held to a sentence the rules wrote", () => {
    expect([...seen].sort()).toEqual(expect.arrayContaining(Object.keys(english.publish.issues).sort()))
  })

  it("only what an issue cannot give the numbers for is left to the rules' English", () => {
    // Which file was the wrong type, and how big the one too big was, are not on the issue.
    expect([...untranslated].sort()).toEqual(["image_size", "image_type", "video_size", "video_type"])
  })

  it("a code with no message, and one whose numbers cannot be known, show the issue's own sentence", () => {
    const rules = allRules[0]
    const unknown: Issue = { level: "error", code: "not_a_code", message: "Something the page has never heard of." }
    expect(issueText(t, unknown, rules, "")).toBe(unknown.message)
    const noLimit: Issue = { level: "error", code: "video_length", message: "Too long." }
    expect(issueText(t, noLimit, { ...rules, media: { ...rules.media, maxVideoSeconds: null } }, "")).toBe("Too long.")
    const noField: Issue = { level: "error", code: "option_nothing_long", message: "Too long a nothing." }
    expect(issueText(t, noField, rules, "")).toBe("Too long a nothing.")
  })
})
