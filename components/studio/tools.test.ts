import { describe, expect, it } from "vitest"

import { placeWords, studioTools, toolWords } from "@/components/studio/tools"
import { english, translator } from "@/tests/messages"

/* The tools' words are written twice: in the messages, which is what a
   creator reads, and in English beside each tool's id, for anything that
   is not a page in a language. These keep the two the same. */

const t = translator("studio.tools")
const words = english.studio.tools as Record<
  string,
  { name: string; title: string; description: string; places: Record<string, { name: string; description: string }> }
>

describe("the tools' words", () => {
  it("are in the messages for every tool and every place, the same as the English in the list", () => {
    for (const tool of studioTools) {
      const { places, ...own } = words[tool.id]
      expect(own).toEqual({ name: tool.name, title: tool.title, description: tool.description })
      expect(Object.keys(places)).toEqual((tool.places ?? []).map((place) => place.id))
      for (const place of tool.places ?? []) expect(places[place.id]).toEqual({ name: place.name, description: place.description })
    }
    expect(Object.keys(words)).toEqual(studioTools.map((tool) => tool.id))
  })

  it("come from the messages", () => {
    const script = studioTools.find((tool) => tool.id === "script")!
    expect(toolWords(t, script)).toEqual({ name: "Script", title: "Write a Buddhist story", description: script.description })
    expect(placeWords(t, script, script.places![1])).toEqual({ name: "My scripts", description: "Every story you have started" })
  })

  it("stay as they are written for a tool or a place the messages do not know", () => {
    const next = { ...studioTools[0], id: "next", name: "Next", title: "The next tool", description: "Not built yet." }
    expect(toolWords(t, next)).toEqual({ name: "Next", title: "The next tool", description: "Not built yet." })
    const place = { ...studioTools[0].places![0], id: "elsewhere", name: "Elsewhere", description: "Somewhere new" }
    expect(placeWords(t, studioTools[0], place)).toEqual({ name: "Elsewhere", description: "Somewhere new" })
  })

  it("name a badge that the messages have", () => {
    for (const tool of studioTools)
      for (const place of tool.places ?? []) if (place.badge) expect(english.studio.badges).toHaveProperty(place.badge)
  })
})
