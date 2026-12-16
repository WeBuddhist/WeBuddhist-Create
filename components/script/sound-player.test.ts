import { describe, expect, it } from "vitest"

import { columnsIn, reach } from "@/components/script/sound-player"

describe("the wave of a sound", () => {
  it("has as many columns as fit, and none where there is no room", () => {
    expect([0, 3, 8, 9, 63].map(columnsIn)).toEqual([0, 1, 1, 2, 11])
  })

  it("lights each column by the loudness of its stretch, wider or narrower than what was measured", () => {
    expect(reach([0, 0, 100, 100, 50, 50], 3)).toEqual([0, 3, 2])
    expect(reach([0, 100], 4)).toEqual([0, 0, 3, 3])
    // Not measured: a flat line.
    expect(reach([], 3)).toEqual([0, 0, 0])
  })
})
