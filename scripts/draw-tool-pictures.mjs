/* Draws the pictures of the studio's tools on its home page
   (components/studio/tool-cards.tsx):

     node --env-file=.env.local scripts/draw-tool-pictures.mjs [tool…]
     node scripts/draw-tool-pictures.mjs --from <dir> [tool…]

   Each is a loose oil-pastel drawing on white paper, in a palette of its
   own, asked of the studio's picture model on the OpenRouter key. The
   white paper around the drawing is then taken out, so the drawing can
   sit on a coloured tile with its own ragged stroke edges, and the result
   is written to public/studio/<tool>.webp with its transparency.

   A drawing comes out differently each time, so draw a few, look, and
   keep the best: `--from <dir>` skips the model and takes out the paper
   of drawings already made, one <tool>.jpg or .png per tool in that
   directory. The pictures committed were made this way, two drawn of
   each and one kept. */

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
/* Next ships sharp; the studio has no other use for it. */
const sharp = createRequire(import.meta.url)("sharp")

const MODEL = "google/gemini-3.1-flash-lite-image"
const WIDTH = 880
const HEIGHT = 660
/** Transparent room left around the drawing, as a share of its size. */
const MARGIN = 0.03

const STYLE = `Style: a loose oil pastel drawing on pure white paper, made of broad, confident, visible strokes with dry rough edges and flecks of white paper showing through everywhere. Flat colours in a small palette, no outlines, no pencil lines, no watercolour washes, no gradients: every shape is built from pastel strokes alone. The drawing is one loose patch in the middle of the paper with its edges ragged, unfinished strokes trailing off into wide white margins on all four sides; the sky, if any, is a few strokes and never reaches the paper's edge. Figures, if any, are small and simple, a few strokes each. Nothing written anywhere: no words, letters, labels or frame.`

/* One drawing per tool, each in its own colours, so that side by side
   they are four papers and not four skies. */
const subjects = {
  library: `An open book lying on a low grey stone in a field of golden ochre and sandy yellow grass, a band of deep green beyond it and a few strokes of salmon pink sky above. Palette: ochre, sandy yellow, deep green, salmon pink, grey; no blue at all.`,
  script: `One small person sitting under a single big tree on a dark green hill, a notebook on their lap, a wide evening sky of salmon pink and warm orange strokes, mustard yellow grass in the foreground. Palette: salmon pink, warm orange, deep green, mustard yellow; no blue at all.`,
  publish: `Three small white paper boats drifting apart on turquoise and cobalt blue water, their ripples a few bold curved strokes, a wide bank of sandy ochre and bright grass green along the bottom. Palette: turquoise, cobalt blue, sandy ochre, grass green, white.`,
  clipper: `A long ribbon of plum purple film strip unrolling in a loose curve across a field of bright grass green and mustard yellow strokes, a pair of simple orange-handled scissors lying beside it; white paper above, no sky. Palette: grass green, mustard yellow, plum purple, orange; no blue at all.`,
}

const args = process.argv.slice(2)
const fromAt = args.indexOf("--from")
const from = fromAt > -1 ? args.splice(fromAt, 2)[1] : null
const only = args

async function drawn(id) {
  if (from) {
    const file = [".jpg", ".jpeg", ".png", ".webp"].map((ext) => join(from, id + ext)).find(existsSync)
    if (!file) throw new Error(`No ${id} drawing in ${from}`)
    return readFileSync(file)
  }
  const key = process.env.OPENROUTER_API_KEY
  if (!key) throw new Error("OPENROUTER_API_KEY is not set: run with --env-file=.env.local, or give --from <dir>")
  const { createOpenRouter } = await import("@openrouter/ai-sdk-provider")
  const { generateImage } = await import("ai")
  const model = createOpenRouter({ apiKey: key }).imageModel(MODEL)
  const { image } = await generateImage({
    model,
    prompt: `${subjects[id]}\n\n${STYLE}`,
    aspectRatio: "4:3",
    abortSignal: AbortSignal.timeout(180_000),
  })
  return Buffer.from(image.uint8Array)
}

/* Takes the paper out. The paper is every pale grey pixel that can be
   reached from the picture's edge through other such pixels, so the white
   inside the drawing, a boat, a page, the flecks between strokes, stays.
   The model draws the paper as a photograph would show it, off-white with
   grain and a little shade toward the corners, so the test is loose; the
   edge left behind is then softened by a hair. */
const PAPER = 175 // a pixel is paper when every channel is at least this...
const GREY = 34 // ...and the channels are within this of each other

async function unpaper(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const paper = new Uint8Array(width * height)
  const isPaper = (i) => {
    const r = data[i * 4]
    const g = data[i * 4 + 1]
    const b = data[i * 4 + 2]
    return Math.min(r, g, b) >= PAPER && Math.max(r, g, b) - Math.min(r, g, b) <= GREY
  }
  const queue = []
  const seed = (i) => {
    if (!paper[i] && isPaper(i)) {
      paper[i] = 1
      queue.push(i)
    }
  }
  for (let x = 0; x < width; x++) {
    seed(x)
    seed((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    seed(y * width)
    seed(y * width + width - 1)
  }
  while (queue.length) {
    const i = queue.pop()
    const x = i % width
    if (x > 0) seed(i - 1)
    if (x < width - 1) seed(i + 1)
    if (i >= width) seed(i - width)
    if (i < (height - 1) * width) seed(i + width)
  }
  const alpha = Buffer.alloc(width * height)
  for (let i = 0; i < width * height; i++) alpha[i] = paper[i] ? 0 : 255
  // sharp widens a one-channel buffer to three on the way through blur;
  // read the first channel at its own stride.
  const blurred = await sharp(alpha, { raw: { width, height, channels: 1 } })
    .blur(0.8)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const soft = blurred.data
  const stride = blurred.info.channels
  let left = width
  let top = height
  let right = 0
  let bottom = 0
  for (let i = 0; i < width * height; i++) {
    const a = soft[i * stride]
    data[i * 4 + 3] = a
    if (a > 8) {
      const x = i % width
      const y = (i / width) | 0
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  const margin = Math.round(Math.max(right - left, bottom - top) * MARGIN)
  left = Math.max(0, left - margin)
  top = Math.max(0, top - margin)
  right = Math.min(width - 1, right + margin)
  bottom = Math.min(height - 1, bottom + margin)
  return sharp(data, { raw: { width, height, channels: 4 } })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .resize(WIDTH, HEIGHT, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 80, alphaQuality: 90 })
    .toBuffer()
}

for (const id of Object.keys(subjects)) {
  if (only.length > 0 && !only.includes(id)) continue
  const out = await unpaper(await drawn(id))
  writeFileSync(join(root, "public/studio", `${id}.webp`), out)
  console.log(`${id}: ${Math.round(out.length / 1024)}K to public/studio/${id}.webp`)
}
