/* What each of the studio's icons is made of, on a 24 by 24 grid.

   An icon is a list of shapes: `line` is traced with the crayon, `fill` is
   coloured in, `hole` is left bare inside a fill. scripts/icons/hand.mjs
   draws them; `npm run icons` writes the result to components/icons/drawn.

   To add an icon, add its name and shapes here, run `npm run icons`, and
   look at it with `npm run icons -- --sheet <file.svg>`. Keep the ink
   between 2 and 22 so nothing touches the edge, and keep shapes few and
   far apart: most of these are shown 16 pixels wide. */

export const line = (d, width) => ({ kind: "line", d, width })
export const fill = (d) => ({ kind: "fill", d })
const hole = (d) => ({ kind: "hole", d })

const oval = (cx, cy, rx, ry) => `M${cx - rx} ${cy} A${rx} ${ry} 0 1 1 ${cx + rx} ${cy} A${rx} ${ry} 0 1 1 ${cx - rx} ${cy} Z`
export const ring = (cx, cy, r) => oval(cx, cy, r, r)
export const dot = (cx, cy, r) => fill(ring(cx, cy, r))

/** A box with rounded corners. */
export const box = (x, y, w, h, r = 1.4) =>
  `M${x + r} ${y} L${x + w - r} ${y} Q${x + w} ${y} ${x + w} ${y + r} L${x + w} ${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} L${x + r} ${y + h} Q${x} ${y + h} ${x} ${y + h - r} L${x} ${y + r} Q${x} ${y} ${x + r} ${y} Z`

const C = 12
const through = (m, shapes) =>
  shapes.map((shape) => {
    const o = shape.move ?? [1, 0, 0, 1, 0, 0]
    return {
      ...shape,
      move: [
        m[0] * o[0] + m[2] * o[1],
        m[1] * o[0] + m[3] * o[1],
        m[0] * o[2] + m[2] * o[3],
        m[1] * o[2] + m[3] * o[3],
        m[0] * o[4] + m[2] * o[5] + m[4],
        m[1] * o[4] + m[3] * o[5] + m[5],
      ],
    }
  })

/** The shapes turned about the middle of the grid, clockwise, in degrees. */
const turn = (degrees, ...shapes) => {
  const a = (degrees * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  return through([cos, sin, -sin, cos, C - C * cos + C * sin, C - C * sin - C * cos], shapes)
}

/** The shapes mirrored left to right. */
const flip = (...shapes) => through([-1, 0, 0, 1, 2 * C, 0], shapes)

/** The shapes moved. */
const shift = (dx, dy, ...shapes) => through([1, 0, 0, 1, dx, dy], shapes)

/* Parts that several icons share. */
const arrow = [line("M4.2 12 L19.6 12"), line("M13.4 5.6 L19.8 12 L13.4 18.4")]
const caret = [line("M9 4.8 L16.2 12 L9 19.2")]
const loop = [line("M17.3 17.3 A7.5 7.5 0 1 1 17.3 6.7 L20.3 9.6"), line("M15.9 9.8 L20.5 9.8 L20.5 5.2")]
const halfLoop = [line("M4.6 10.4 A7.6 7.6 0 0 1 17.6 6.9 L19.9 9.3"), line("M15.6 9.6 L20.2 9.6 L20.2 5")]
const round = line(ring(12, 12, 8.6))
const page = "M6 3.6 L13.4 3.6 L18.4 8.6 L18.4 20.4 L6 20.4 Z"
const speaker = line("M3.4 9.4 L7.4 9.4 L12.4 5.2 L12.4 18.8 L7.4 14.6 L3.4 14.6 Z")
const book = [
  line("M12 7.2 Q9 4.7 3.4 5.1 L3.4 17.6 Q9 17.2 12 19.7 Q15 17.2 20.6 17.6 L20.6 5.1 Q15 4.7 12 7.2 Z"),
  line("M12 7.6 L12 19.2", 1.8),
]
const corner = line("M4.4 9.2 L4.4 4.4 L9.2 4.4")
const cornerIn = line("M4 9.4 L9.4 9.4 L9.4 4")
const star = (cx, cy, r, pinch = 0.14) => {
  const k = r * pinch
  return `M${cx} ${cy - r} C${cx + k} ${cy - r * 0.45} ${cx + r * 0.45} ${cy - k} ${cx + r} ${cy} C${cx + r * 0.45} ${cy + k} ${cx + k} ${cy + r * 0.45} ${cx} ${cy + r} C${cx - k} ${cy + r * 0.45} ${cx - r * 0.45} ${cy + k} ${cx - r} ${cy} C${cx - r * 0.45} ${cy - k} ${cx - k} ${cy - r * 0.45} ${cx} ${cy - r} Z`
}
const plugLeft = [line("M2.2 12 L5.4 12"), line("M11.6 7.4 L9 7.4 Q5.6 7.6 5.6 12 Q5.6 16.4 9 16.6 L11.6 16.6 Z")]
const lockBody = [line(box(5, 10.4, 14, 10, 1.6)), dot(12, 15.4, 1.35)]

export const drawings = {
  /* Arrows and carets */
  ArrowRight: arrow,
  ArrowLeft: turn(180, ...arrow),
  ArrowUp: turn(-90, ...arrow),
  ArrowDown: turn(90, ...arrow),
  ArrowUpRight: [line("M6.4 17.6 L17.4 6.6"), line("M8.4 6.4 L17.6 6.4 L17.6 15.6")],
  ArrowSquareOut: [
    line("M10.6 5.6 L6.4 5.6 Q4.8 5.6 4.8 7.2 L4.8 17.6 Q4.8 19.2 6.4 19.2 L16.8 19.2 Q18.4 19.2 18.4 17.6 L18.4 13.4"),
    line("M11.6 12.4 L19.4 4.6"),
    line("M14.2 4.4 L19.6 4.4 L19.6 9.8"),
  ],
  ArrowClockwise: loop,
  ArrowCounterClockwise: flip(...loop),
  ArrowsClockwise: [...halfLoop, ...turn(180, ...halfLoop)],
  Repeat: (() => {
    const half = [line("M4.4 12.4 L4.4 10.4 Q4.4 7.4 7.4 7.4 L19 7.4"), line("M16 4.2 L19.4 7.4 L16 10.6", 1.9)]
    return [...half, ...turn(180, ...half)]
  })(),
  CaretRight: caret,
  CaretLeft: turn(180, ...caret),
  CaretUp: turn(-90, ...caret),
  CaretDown: turn(90, ...caret),
  CaretUpDown: [line("M7.4 9.6 L12 5 L16.6 9.6"), line("M7.4 14.4 L12 19 L16.6 14.4")],
  CornersOut: [corner, ...turn(90, corner), ...turn(180, corner), ...turn(270, corner)],
  CornersIn: [cornerIn, ...turn(90, cornerIn), ...turn(180, cornerIn), ...turn(270, cornerIn)],
  DownloadSimple: [line("M12 3.8 L12 14.6"), line("M7.4 10.4 L12 15 L16.6 10.4"), line("M4.4 19.8 L19.6 19.8")],
  UploadSimple: [line("M12 15.4 L12 4.4"), line("M7.4 8.8 L12 4.2 L16.6 8.8"), line("M4.4 19.8 L19.6 19.8")],
  SignOut: [
    line("M10 4.4 L6 4.4 Q4.4 4.4 4.4 6 L4.4 18 Q4.4 19.6 6 19.6 L10 19.6"),
    line("M10.4 12 L20 12"),
    line("M16 7.8 L20.2 12 L16 16.2"),
  ],

  /* Marks */
  Check: [line("M4.4 12.6 L9.6 17.8 L19.8 6.8", 2.2)],
  X: [line("M5.8 5.8 L18.2 18.2", 2.1), line("M18.2 5.8 L5.8 18.2", 2.1)],
  Plus: [line("M12 4.4 L12 19.6", 2.1), line("M4.4 12 L19.6 12", 2.1)],
  List: [line("M4.2 6.4 L19.8 6.4"), line("M4.2 12 L19.8 12"), line("M4.2 17.6 L19.8 17.6")],
  TextAlignLeft: [
    line("M4.2 5.4 L19.8 5.4", 1.9),
    line("M4.2 9.8 L14 9.8", 1.9),
    line("M4.2 14.2 L19.8 14.2", 1.9),
    line("M4.2 18.6 L14 18.6", 1.9),
  ],
  DotsThree: [dot(5.2, 12, 1.75), dot(12, 12, 1.75), dot(18.8, 12, 1.75)],
  CheckCircle: [round, line("M7.9 12.3 L10.8 15.2 L16.3 9.4")],
  XCircle: [round, line("M9 9 L15 15"), line("M15 9 L9 15")],
  WarningCircle: [round, line("M12 7.4 L12 12.6"), dot(12, 16.2, 1.3)],
  Info: [round, dot(12, 7.9, 1.3), line("M12 11.4 L12 16.6")],
  Warning: [line("M12 3.6 L21.6 20 L2.4 20 Z"), line("M12 9.8 L12 13.6"), dot(12, 16.8, 1.2)],
  Spinner: [0, 45, 90, 135, 180, 225, 270, 315].flatMap((a) => turn(a, line("M12 2.8 L12 6.6", 1.9))),

  /* Things round */
  Clock: [round, line("M12 7.2 L12 12.2 L15.6 14.2")],
  Compass: [round, fill("M16.2 7.8 L13.7 13.7 L7.8 16.2 L10.3 10.3 Z"), hole(ring(12, 12, 1))],
  Globe: [round, line("M3.6 12 L20.4 12", 1.8), line(oval(12, 12, 3.9, 8.5), 1.8)],
  GlobeHemisphereWest: [
    round,
    fill("M6.2 7.4 Q9 5.4 11.6 6.6 Q12 8.4 10.4 9.2 Q9.6 10.6 8 10.8 Q6.6 12.2 4.8 11.6 Q4.4 9.2 6.2 7.4 Z"),
    fill("M9.4 12.8 Q11.8 12.6 12.8 14.4 Q12.6 16.8 11 18.6 Q9.8 19.6 9.2 17.8 Q8.2 15.2 8.4 13.6 Q8.6 12.9 9.4 12.8 Z"),
    fill("M16.4 8.2 Q18.6 8.6 19.4 10.8 Q19.6 12.8 18.2 13.6 Q16.4 13.2 15.8 11.4 Q15.4 9.2 16.4 8.2 Z"),
  ],
  Lifebuoy: [round, line(ring(12, 12, 3.5), 1.8), ...[45, 135, 225, 315].flatMap((a) => turn(a, line("M12 4.4 L12 7.6", 1.8)))],
  MagnifyingGlass: [line(ring(10.6, 10.6, 6.3)), line("M15.4 15.4 L20.2 20.2", 2.3)],
  Sun: [dot(12, 12, 3.9), ...[0, 45, 90, 135, 180, 225, 270, 315].flatMap((a) => turn(a, line("M12 2.6 L12 5.2", 1.8)))],
  Moon: [fill("M20.2 14.4 A8.7 8.7 0 1 1 9.6 3.8 A6.9 6.9 0 0 0 20.2 14.4 Z")],
  Balloon: [line(oval(12, 9.6, 6, 6.9)), fill("M10 20.4 L12 16.2 L14 20.4 Z")],
  ChatCircle: [line("M7.2 18.9 A8.5 8.5 0 1 0 5 16.6 L3.8 20.2 Z")],
  ChatText: [
    line(
      "M5.6 4.8 L18.4 4.8 Q20.6 4.8 20.6 7 L20.6 14.8 Q20.6 17 18.4 17 L10 17 L5.8 20.6 L5.8 17 Q3.4 17 3.4 14.8 L3.4 7 Q3.4 4.8 5.6 4.8 Z",
    ),
    line("M8 9.2 L16 9.2", 1.7),
    line("M8 12.8 L13.4 12.8", 1.7),
  ],
  Heart: [
    line(
      "M12 20 C5.4 15.8 3.2 11.8 3.6 8.6 C4 5.6 7 4 9.5 5 C10.8 5.5 11.6 6.4 12 7.4 C12.4 6.4 13.2 5.5 14.5 5 C17 4 20 5.6 20.4 8.6 C20.8 11.8 18.6 15.8 12 20 Z",
    ),
  ],
  GenderFemale: [line(ring(12, 8.8, 5.2)), line("M12 14.2 L12 21.4"), line("M8.6 17.9 L15.4 17.9")],
  GenderMale: [line(ring(9.8, 14.2, 5.5)), line("M13.9 10.1 L19.8 4.2"), line("M14.6 4.2 L19.8 4.2 L19.8 9.4")],

  /* Stars */
  StarFour: [fill(star(12, 12, 9.6))],
  Sparkle: [fill(star(10.4, 13.2, 8.2)), dot(19.2, 5, 1.5)],
  Lightning: [fill("M13.9 2.4 L4.8 13.4 L10.8 13.4 L9.5 21.6 L19.2 10.2 L13 10.2 Z")],

  /* Writing and pictures */
  PencilSimple: [line("M15.6 4.4 L19.6 8.4 L8.6 19.4 L4.4 19.6 L4.6 15.4 Z"), line("M13 7.2 L16.8 11", 1.7)],
  PenNib: [
    line("M3.6 20.4 L5.4 11 Q5.7 9.7 7 9.3 L13.4 7.5 L16.5 10.6 L14.7 17 Q14.3 18.3 13 18.6 Z"),
    line("M13.4 7.5 L16.3 4.6 Q17 4 17.8 4.6 L19.4 6.2 Q20 7 19.4 7.7 L16.5 10.6"),
    line("M4.4 19.6 L9.4 14.6", 1.7),
    dot(10.5, 13.5, 1.5),
  ],
  NotePencil: [
    line("M10.8 4.6 L6 4.6 Q4.4 4.6 4.4 6.2 L4.4 18 Q4.4 19.6 6 19.6 L17.8 19.6 Q19.4 19.6 19.4 18 L19.4 13.2"),
    line("M17.2 3.4 L20.6 6.8 L13.2 14.2 L9.8 14.2 L9.8 10.8 Z", 1.9),
  ],
  PaintBrush: [
    line("M20.2 3.8 L11.6 12.4", 2.6),
    fill("M10.4 13.4 Q12.4 15.8 10.2 18.4 Q7.6 20.8 3 20.4 Q5.2 18.6 5.2 16.6 Q5.4 13.8 7.6 12.8 Q9.2 12.2 10.4 13.4 Z"),
  ],
  Copy: [line(box(8.6, 8.6, 11.4, 11.4, 1.5)), line("M5.4 15.4 Q4 15.4 4 14 L4 5.4 Q4 4 5.4 4 L14 4 Q15.4 4 15.4 5.4")],
  CopySimple: [line(box(4, 8.6, 11.4, 11.4, 1.5)), line("M8.6 5.4 Q8.6 4 10 4 L18.6 4 Q20 4 20 5.4 L20 14 Q20 15.4 18.6 15.4")],
  FileText: [line(page), line("M9.2 12.4 L15.2 12.4", 1.7), line("M9.2 16.2 L15.2 16.2", 1.7)],
  FilePdf: [line(page), line("M12.2 9.6 L12.2 16.4", 1.8), line("M9.5 13.8 L12.2 16.6 L14.9 13.8", 1.8)],
  Files: [
    line("M4.6 8.4 L10.6 8.4 L14.6 12.4 L14.6 20.4 L4.6 20.4 Z"),
    line("M9.4 4.8 L9.4 3.6 L15.4 3.6 L19.4 7.6 L19.4 15.6 L18.2 15.6"),
  ],
  Article: [line(box(3.4, 4.4, 17.2, 15.2, 1.6)), line("M7.4 9.6 L16.6 9.6", 1.8), line("M7.4 14.4 L13 14.4", 1.8)],
  Table: [line(box(3.4, 4.8, 17.2, 14.4, 1.4)), line("M3.8 10 L20.2 10", 1.7), line("M9.6 10.2 L9.6 18.8", 1.7)],
  SquaresFour: [
    line(box(4, 4, 6.4, 6.4, 1)),
    line(box(13.6, 4, 6.4, 6.4, 1)),
    line(box(4, 13.6, 6.4, 6.4, 1)),
    line(box(13.6, 13.6, 6.4, 6.4, 1)),
  ],
  CalendarBlank: [line(box(3.8, 5, 16.4, 15.2, 1.6)), line("M4.2 10 L19.8 10", 1.8), line("M8 3 L8 6.6"), line("M16 3 L16 6.6")],
  Image: [line(box(3.4, 4.8, 17.2, 14.4, 1.6)), line("M4 16.8 L8.6 12.2 L12.4 16 L14.8 13.6 L19.8 18.4", 1.8), dot(15.4, 9.2, 1.4)],
  Images: [
    line(box(6.8, 3.8, 13.8, 11.6, 1.4)),
    line("M3.6 8.4 L3.6 18.6 Q3.6 20.2 5.2 20.2 L17 20.2"),
    line("M7.4 13.4 L10.8 10.2 L13.6 12.8 L15.6 11 L20 14.8", 1.7),
  ],
  FilmStrip: [
    line(box(3.4, 4.8, 17.2, 14.4, 1.4)),
    line("M8 5.2 L8 18.8", 1.7),
    line("M16 5.2 L16 18.8", 1.7),
    line("M4 12 L7.6 12", 1.6),
    line("M16.4 12 L20 12", 1.6),
  ],
  FilmSlate: [line(box(3.8, 10.2, 16.4, 10, 1.4)), fill("M3.2 6.4 L18.8 2.6 L19.6 5.8 L4 9.6 Z")],
  Scissors: [line(ring(6.2, 7, 2.7), 1.9), line(ring(6.2, 17, 2.7), 1.9), line("M8.5 8.6 L20.6 17.4", 2), line("M8.5 15.4 L20.6 6.6", 2)],
  /* A clip's words written on it: a screen with two lines along its foot. */
  Subtitles: [line(box(3.2, 4.8, 17.6, 14.4, 1.6)), line("M7 11.6 L12.4 11.6", 1.8), line("M7 15.4 L17 15.4", 1.8)],
  /* The three shapes a clip's picture can take (lib/clipper/rules.ts): an upright screen filled, an upright screen with the whole picture across its middle, and the picture as filmed. */
  FrameUpright: [line(box(6.6, 2.6, 10.8, 18.8, 1.8), 1.9), fill(box(9.4, 5.6, 5.2, 12.8, 0.5))],
  FrameUprightWhole: [line(box(6.6, 2.6, 10.8, 18.8, 1.8), 1.9), fill(box(8.9, 9, 6.2, 6, 0.5))],
  FrameWide: [line(box(2.6, 6.2, 18.8, 11.6, 1.8), 1.9), fill(box(5.6, 9, 12.8, 6, 0.5))],
  Desktop: [line(box(3.4, 4.2, 17.2, 11.8, 1.6)), line("M12 16.2 L12 19.6"), line("M8 20 L16 20")],
  TerminalWindow: [line(box(3.4, 4.4, 17.2, 15.2, 1.6)), line("M7.4 9.4 L10.4 12 L7.4 14.6", 1.8), line("M12.6 15 L16.2 15", 1.8)],
  BookOpen: book,
  BookOpenText: [...book, line("M6.2 10.6 L9.3 11.3", 1.6), line("M14.7 11.3 L17.8 10.6", 1.6)],
  Books: [line(box(3.4, 4, 9, 16, 1)), line("M7.9 4.4 L7.9 19.6", 1.8), line("M14.4 6.6 L18 5.4 L21.6 18.8 L18 20 Z")],
  BookmarkSimple: [line("M6.4 4.4 L17.6 4.4 L17.6 20.2 L12 16 L6.4 20.2 Z")],
  MapTrifold: [
    line("M3.4 6.4 L9 4.4 L15 7 L20.6 5 L20.6 17.6 L15 19.6 L9 17 L3.4 19 Z"),
    line("M9 4.8 L9 16.8", 1.7),
    line("M15 7.2 L15 19.2", 1.7),
  ],
  TextAa: [
    line("M2.8 18.6 L7.9 5.4 L13 18.6"),
    line("M5 14.2 L10.8 14.2", 1.7),
    line(ring(17.6, 15.2, 3.1), 1.9),
    line("M20.8 11.6 L20.8 18.6", 1.9),
  ],
  Quotes: (() => {
    const mark = fill("M4 6.4 L10.4 6.4 L10.4 13.6 Q10.4 17.8 6.2 18.4 L6.2 16 Q8.2 15.6 8.2 13 L4 13 Z")
    return [mark, ...shift(9.6, 0, mark)]
  })(),

  /* Things */
  House: [
    line("M3.8 10.8 L12 3.6 L20.2 10.8 L20.2 18.6 Q20.2 20.2 18.6 20.2 L5.4 20.2 Q3.8 20.2 3.8 18.6 Z"),
    line("M10 19.8 L10 14.6 L14 14.6 L14 19.8", 1.8),
  ],
  Trash: [
    line("M4.2 6.6 L19.8 6.6"),
    line("M6.4 7 L7.2 19 Q7.3 20.4 8.7 20.4 L15.3 20.4 Q16.7 20.4 16.8 19 L17.6 7"),
    line("M9.2 6.2 L9.2 4.6 Q9.2 3.4 10.4 3.4 L13.6 3.4 Q14.8 3.4 14.8 4.6 L14.8 6.2", 1.8),
    line("M10.3 10.6 L10.3 16.4", 1.6),
    line("M13.7 10.6 L13.7 16.4", 1.6),
  ],
  Lock: [...lockBody, line("M8.2 10 L8.2 7.8 Q8.2 3.8 12 3.8 Q15.8 3.8 15.8 7.8 L15.8 10")],
  LockOpen: [...lockBody, line("M8.2 10 L8.2 7.6 Q8.2 3.6 12 3.6 Q15 3.6 15.8 6.4")],
  LinkSimple: [
    line("M9.2 14.8 L14.8 9.2"),
    line("M10.8 7.2 L12.6 5.4 Q15.5 2.8 18.4 5.6 Q21.2 8.5 18.6 11.4 L16.8 13.2"),
    line("M13.2 16.8 L11.4 18.6 Q8.5 21.2 5.6 18.4 Q2.8 15.5 5.4 12.6 L7.2 10.8"),
  ],
  Microphone: [
    fill(box(8.8, 2.8, 6.4, 11.4, 3.1)),
    line("M5.6 11.2 Q5.6 17.2 12 17.2 Q18.4 17.2 18.4 11.2", 1.9),
    line("M12 17.4 L12 20.8", 1.9),
  ],
  SpeakerHigh: [speaker, line("M15.6 9.2 Q17.4 12 15.6 14.8", 1.8), line("M18.4 6.4 Q22 12 18.4 17.6", 1.8)],
  SpeakerSlash: [speaker, line("M16 9.4 L21 14.6", 1.9), line("M21 9.4 L16 14.6", 1.9)],
  WifiSlash: [
    line("M3.4 9.6 Q12 2.4 20.6 9.6", 1.9),
    line("M6.8 13.4 Q12 9 17.2 13.4", 1.9),
    dot(12, 17.8, 1.5),
    line("M5.4 3.4 L18.6 20.6", 1.9),
  ],
  LightbulbFilament: [
    line("M9 17 Q5.2 14.2 5.5 10 Q6 4 12 3.8 Q18 4 18.5 10 Q18.8 14.2 15 17 Z"),
    line("M9.4 20.6 L14.6 20.6"),
    line("M9.8 10.4 L12 12.8 L14.2 10.4", 1.5),
    line("M12 12.8 L12 16.6", 1.5),
  ],
  Hourglass: [line("M6.4 3.8 L17.6 3.8 L17.6 6.8 L12 12 L6.4 6.8 Z"), line("M6.4 20.2 L17.6 20.2 L17.6 17.2 L12 12 L6.4 17.2 Z")],
  Funnel: [line("M3.8 4.8 L20.2 4.8 L14 12.4 L14 18.6 L10 20.2 L10 12.4 Z")],
  PuzzlePiece: [
    line(
      "M4.4 8.6 L8.8 8.6 Q7.4 4 11 3.8 Q14.6 4 13.2 8.6 L17.6 8.6 L17.6 12.6 Q22 11.2 22.2 14.6 Q22 18 17.6 16.6 L17.6 20.2 L4.4 20.2 Z",
    ),
  ],
  Plugs: turn(
    -45,
    ...shift(-2.2, 0, ...plugLeft, line("M11.8 10 L13.6 10", 1.7), line("M11.8 14 L13.6 14", 1.7)),
    ...flip(...shift(-2.2, 0, ...plugLeft)),
  ),
  PlugsConnected: turn(-45, ...shift(0.6, 0, ...plugLeft), ...flip(...shift(0.6, 0, ...plugLeft))),
  PaperPlaneTilt: [line("M20.6 3.4 L3.2 9 L10.2 13.8 L15 20.8 Z"), line("M10.6 13.4 L14.8 9.2", 1.8)],
  ShareFat: [line("M13.4 4.2 L21.2 11.6 L13.4 19 L13.4 14.8 Q7 14.4 3.2 18.8 Q4 10.6 13.4 8.6 Z")],
  ShareNetwork: [dot(6.4, 12, 2.9), dot(17.2, 5.8, 2.9), dot(17.2, 18.2, 2.9), line("M8.4 10.8 L15 7", 1.8), line("M8.4 13.2 L15 17", 1.8)],
  ThumbsUp: [
    line("M7.6 10.4 L7.6 19.6 L4 19.6 L4 10.4 Z"),
    line("M7.6 10.4 L11.4 3.4 Q14.2 3.6 14.2 6.4 L14.2 9 L19 9 Q20.9 9.2 20.6 11.2 L19.6 17.8 Q19.2 19.6 17.4 19.6 L7.6 19.6"),
  ],
  UsersThree: (() => {
    const beside = [dot(4.5, 10.2, 2.05), fill("M1.6 17.8 Q1.8 13.8 4.6 13.8 Q5.8 13.8 6.5 14.5 Q5.4 16 5.3 17.8 Z")]
    return [dot(12, 8.4, 3.1), fill("M6.8 19.8 Q7 13.8 12 13.8 Q17 13.8 17.2 19.8 Z"), ...beside, ...flip(...beside)]
  })(),
  FlowerLotus: (() => {
    const side = [line("M9 9.6 Q7 7.4 5 7.2 Q4.4 15 12 19.6", 1.8), line("M4.9 12.4 Q3.2 12.6 2 13.6 Q4.6 19.6 12 19.6", 1.8)]
    return [line("M12 3.8 Q16.4 9.6 12 19.6 Q7.6 9.6 12 3.8 Z", 1.8), ...side, ...flip(...side)]
  })(),
  Butterfly: (() => {
    const wing = fill("M11.5 10 Q8.6 4.6 4.6 4.2 Q2.5 4.3 2.7 7 Q3.1 11 5 12.2 Q3.6 13.6 4.4 16 Q5.6 19.6 8.8 19 Q11 18.2 11.5 14.4 Z")
    return [wing, ...flip(wing)]
  })(),

  /* Playing */
  Play: [fill("M6.8 4.2 L19.8 12 L6.8 19.8 Z")],
  Pause: [fill(box(5.6, 4.4, 4.6, 15.2, 0.9)), fill(box(13.8, 4.4, 4.6, 15.2, 0.9))],
  Stop: [fill(box(5.2, 5.2, 13.6, 13.6, 1.6))],
}
