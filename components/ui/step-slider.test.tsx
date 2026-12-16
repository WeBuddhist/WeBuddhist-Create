import { renderToString } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { settle, StepSlider } from "./step-slider"

describe("the spring the slider's knob travels on", () => {
  it("is where it started, at the speed it started, when no time has passed", () => {
    expect(settle(10, 40, 100, 0)).toEqual([10, 40])
  })

  it("comes home in about a third of a second and never passes it from rest", () => {
    let [place, speed] = [0, 0]
    let furthest = 0
    for (let frame = 0; frame < 20; frame++) {
      ;[place, speed] = settle(place, speed, 100, 1 / 60)
      furthest = Math.max(furthest, place)
    }
    // A third of a second on.
    expect(place).toBeGreaterThan(98)
    expect(furthest).toBeLessThanOrEqual(100)
    expect(Math.abs(speed)).toBeLessThan(60)
  })

  it("gives the same answer in one long step as in many short ones", () => {
    let [place, speed] = [0, 300]
    for (let frame = 0; frame < 12; frame++) [place, speed] = settle(place, speed, 50, 1 / 120)
    const [once, onceSpeed] = settle(0, 300, 50, 0.1)
    expect(place).toBeCloseTo(once, 6)
    expect(speed).toBeCloseTo(onceSpeed, 6)
  })

  it("carries on from a throw, past home and back, and still ends there", () => {
    const [soon] = settle(100, 800, 100, 0.05)
    expect(soon).toBeGreaterThan(100)
    const [later, speed] = settle(100, 800, 100, 1)
    expect(later).toBeCloseTo(100, 3)
    expect(speed).toBeCloseTo(0, 2)
  })
})

describe("the slider over fixed stops", () => {
  const html = renderToString(
    <StepSlider stops={5} value={1} onValueChange={() => {}} getAriaValueText={(stop) => `stop ${stop + 1} of 5`} aria-label="Effort" />,
  )

  it("is one range input over the stops, read out in words", () => {
    expect(html.match(/<input[^>]*type="range"/g)).toHaveLength(1)
    expect(html).toMatch(/<input(?=[^>]*type="range")(?=[^>]*min="0")(?=[^>]*max="4")(?=[^>]*step="1")/)
    expect(html).toContain('aria-valuetext="stop 2 of 5"')
  })

  it("is drawn in its place before any script runs: a quarter of the way along, with a dot for each stop on the track and in the fill", () => {
    expect(html).toContain("--knob-at:0.25")
    expect(html).not.toContain("--knob-x:")
    // Five dots on the track, five in the fill, and a star for each stop but the last.
    expect(html.match(/left:calc\(/g)).toHaveLength(14)
  })

  it("is lit only at the last stop: the fill says so and its stars twinkle", () => {
    expect(html).not.toContain("data-peak")
    expect(html).not.toContain("animate-twinkle")

    const top = renderToString(<StepSlider stops={5} value={4} onValueChange={() => {}} aria-label="Effort" />)
    expect(top).toContain('data-peak="true"')
    expect(top.match(/animate-twinkle/g)).toHaveLength(4)
  })
})
