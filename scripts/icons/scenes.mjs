/* The larger drawings that move: what each is made of, part by part.

   A scene is drawn by the same hand as the icons (scripts/icons/hand.mjs),
   on a grid of its own size, and each of its parts is drawn on its own so
   that the page can move one without the others. `npm run icons` writes a
   scene's parts beside the component that shows it; the shapes are the
   icons' own: `line` is traced with the crayon, `fill` is coloured in. */

import { box, dot, fill, line, ring } from "./drawings.mjs"

/* While a video waits for its clips (components/clipper/waiting-scene.tsx):
   three small scenes on one stage, one for each step. The sound comes out
   of the video; it is written down on a page; the film is cut. */

/** A line of handwriting: a wave from `x` to `to`, along `y`. */
const written = (x, y, to) => {
  let d = `M${x} ${y}`
  for (let at = x, up = true; at < to - 0.1; at += 2, up = !up) d += ` Q${at + 1} ${y + (up ? -1.15 : 1.15)} ${Math.min(at + 2, to)} ${y}`
  return line(d, 1.15)
}

/** A bar of sound, as tall as it gets: the page makes it rise and fall. */
const bar = (x, half) => [line(`M${x} ${14 - half} L${x} ${14 + half}`, 1.5)]

/** The four pictures on the film, and the holes along its edges. */
const FRAMES = [6.2, 15.4, 24.6, 33.8]
const holes = [9.9, 20.1].flatMap((y) => Array.from({ length: 12 }, (_, i) => dot(7.1 + i * 3.07, y, 0.6)))

const clipperWaiting = {
  /** The grid the parts are drawn on. */
  size: [48, 28],
  parts: {
    /* Step one: a film slate, and the sound that comes out of it. */
    slate: [line(box(6.5, 10.4, 15, 11.2, 1.4), 1.5), line("M10.2 15.2 L17.8 15.2", 1.15), line("M10.2 18.4 L15 18.4", 1.15)],
    slateArm: [fill("M6.3 6.5 L21.2 3.6 L21.8 6.5 L6.9 9.4 Z")],
    bar0: bar(26.6, 2),
    bar1: bar(29.8, 4.6),
    bar2: bar(33, 7),
    bar3: bar(36.2, 3.6),
    bar4: bar(39.4, 5.6),
    bar5: bar(42.6, 2.4),

    /* Step two: a page, the lines written on it, and the pencil that writes them. */
    page: [line("M13 3.4 L29.4 3.4 L35 9 L35 24.8 L13 24.8 Z", 1.5), line("M29.4 3.8 L29.4 9 L34.6 9", 1.15)],
    written0: [written(16.6, 11.6, 30.6)],
    written1: [written(16.6, 14.8, 30.6)],
    written2: [written(16.6, 18, 30.6)],
    written3: [written(16.6, 21.2, 24.6)],
    pencil: [line("M16.6 11.4 L16.9 8.6 L24.3 1.2 L26.9 3.8 L19.5 11.2 Z", 1.3), line("M22.6 2.9 L25.2 5.5", 1.1)],

    /* Step three: the film, the pictures chosen from it, and the scissors. */
    film: [line(box(4, 8, 40, 14, 1.5), 1.5), ...FRAMES.map((x) => line(box(x, 11.7, 8, 6.6, 0.7), 1.1)), ...holes],
    chosen0: [fill(box(FRAMES[1] + 0.4, 12.1, 7.2, 5.8, 0.4))],
    chosen1: [fill(box(FRAMES[3] + 0.4, 12.1, 7.2, 5.8, 0.4))],
    bladeA: [line(ring(12.1, 2.9, 2.05), 1.25), line("M13.3 4.7 L16.6 13.4", 1.4)],
    bladeB: [line(ring(17.5, 2.9, 2.05), 1.25), line("M16.3 4.7 L13 13.4", 1.4)],
  },
}

export const scenes = {
  "components/clipper/waiting-drawn.ts": clipperWaiting,
}
