/* The hand that draws the studio's icons (scripts/draw-icons.mjs).

   An icon is described in scripts/icons/drawings.mjs as a few plain shapes
   on a 24 by 24 grid: lines to trace with a crayon, shapes to colour in,
   and holes to leave. This file turns those into one filled outline, drawn
   the way a hand with an oil pastel would: lines that bow a little, a
   stroke that swells and thins, a rough edge, and the odd fleck of paper
   showing through.

   Nothing here is random from one run to the next. Every wobble comes from
   the icon's name, so drawing the set again gives the same set. */

/** The drawing grid is 24 wide; what is written out is 480 wide, in whole numbers. */
export const GRID = 24
export const BOX = 480
const SCALE = BOX / GRID

/* How the crayon behaves, in grid units. It is pressed hard and held
   loosely: turn these down for a neater hand. */
const WIDTH = 2.3 // a line's width, unless the drawing says otherwise
const HEAVY = 1.12 // every width a drawing asks for is drawn this much wider
const STEP = 0.34 // distance between two points of an outline
const BOW = 0.46 // how far a line strays from where it was aimed
const BOW_LENGTH = 6 // ...over this distance
const TREMOR = 0.13 // a finer shake on top
const TREMOR_LENGTH = 1.7
const PRESSURE = 0.27 // how much a stroke swells and thins, as a share of its width
const PRESSURE_LENGTH = 5
const GRAIN = 0.2 // the rough edge
const GRAIN_LENGTH = 1.2
const TOOTH = 0.11 // a finer roughness on top of it
const TOOTH_LENGTH = 0.55
const JITTER = 0.04 // and the edge's finest tooth
const BITE = 0.42 // how deep the paper's grain bites into an edge, where it does
const BITE_LENGTH = 0.75
const SLANT = (3.2 * Math.PI) / 180 // no two strokes are set down quite square to each other
const DRIFT = 0.24 // ...or quite where they were meant to go
const OVERLAP = 1.5 // how far past its start a ring is carried on, as a hand closes a circle
const CORNER = (30 * Math.PI) / 180 // a turn sharper than this is a corner, not a curve

/* ---------- numbers from a name ---------- */

function hash(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** A stream of numbers from 0 up to 1, the same every time for the same seed. */
function stream(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A smooth wandering value from -1 to 1 along a line. With `period`, it comes back to where it began. */
function wander(seed, period) {
  const at = (i) => {
    const k = period ? ((i % period) + period) % period : i
    return (hash(`${seed}:${k}`) / 4294967295) * 2 - 1
  }
  return (x) => {
    const i = Math.floor(x)
    const f = x - i
    const u = f * f * (3 - 2 * f)
    return at(i) + (at(i + 1) - at(i)) * u
  }
}

/* ---------- reading a path ---------- */

const DENSE = 0.12

function line(out, a, b) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / DENSE))
  for (let i = 1; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])
}

function curve(out, at, reach) {
  const n = Math.max(4, Math.ceil(reach / DENSE))
  for (let i = 1; i <= n; i++) out.push(at(i / n))
}

/* An SVG arc, from its end points to its centre. */
function arc(out, a, rx, ry, turn, large, sweep, b) {
  if (rx === 0 || ry === 0) return line(out, a, b)
  const phi = (turn * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (a[0] - b[0]) / 2
  const dy = (a[1] - b[1]) / 2
  const x1 = cos * dx + sin * dy
  const y1 = -sin * dx + cos * dy
  rx = Math.abs(rx)
  ry = Math.abs(ry)
  const grow = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
  if (grow > 1) {
    rx *= Math.sqrt(grow)
    ry *= Math.sqrt(grow)
  }
  const top = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / (rx * rx * y1 * y1 + ry * ry * x1 * x1)))
  const cx1 = (k * rx * y1) / ry
  const cy1 = (-k * ry * x1) / rx
  const cx = cos * cx1 - sin * cy1 + (a[0] + b[0]) / 2
  const cy = sin * cx1 + cos * cy1 + (a[1] + b[1]) / 2
  const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
  const start = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry)
  let sweepBy = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry)
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI
  const n = Math.max(4, Math.ceil((Math.abs(sweepBy) * Math.max(rx, ry)) / DENSE))
  for (let i = 1; i <= n; i++) {
    const t = start + (sweepBy * i) / n
    const x = rx * Math.cos(t)
    const y = ry * Math.sin(t)
    out.push([cos * x - sin * y + cx, sin * x + cos * y + cy])
  }
}

/** The lines of a path (M L H V C Q A Z, in capitals), each as closely spaced points. */
function read(d) {
  const words = d.match(/[MLHVCQAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []
  const lines = []
  let now = null
  let pen = [0, 0]
  let i = 0
  const num = () => Number(words[i++])
  while (i < words.length) {
    const word = words[i++]
    const more = () => i < words.length && !/[A-Z]/i.test(words[i])
    if (word === "M") {
      pen = [num(), num()]
      now = { points: [pen], closed: false }
      lines.push(now)
      while (more()) line(now.points, pen, (pen = [num(), num()]))
    } else if (word === "L") {
      do line(now.points, pen, (pen = [num(), num()]))
      while (more())
    } else if (word === "H") {
      line(now.points, pen, (pen = [num(), pen[1]]))
    } else if (word === "V") {
      line(now.points, pen, (pen = [pen[0], num()]))
    } else if (word === "C") {
      do {
        const a = pen
        const b = [num(), num()]
        const c = [num(), num()]
        const e = [num(), num()]
        const reach = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]) + Math.hypot(e[0] - c[0], e[1] - c[1])
        curve(
          now.points,
          (t) => {
            const s = 1 - t
            return [
              s * s * s * a[0] + 3 * s * s * t * b[0] + 3 * s * t * t * c[0] + t * t * t * e[0],
              s * s * s * a[1] + 3 * s * s * t * b[1] + 3 * s * t * t * c[1] + t * t * t * e[1],
            ]
          },
          reach,
        )
        pen = e
      } while (more())
    } else if (word === "Q") {
      do {
        const a = pen
        const b = [num(), num()]
        const e = [num(), num()]
        const reach = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(e[0] - b[0], e[1] - b[1])
        curve(
          now.points,
          (t) => {
            const s = 1 - t
            return [s * s * a[0] + 2 * s * t * b[0] + t * t * e[0], s * s * a[1] + 2 * s * t * b[1] + t * t * e[1]]
          },
          reach,
        )
        pen = e
      } while (more())
    } else if (word === "A") {
      do {
        const rx = num()
        const ry = num()
        const turn = num()
        const large = num()
        const sweep = num()
        const end = [num(), num()]
        arc(now.points, pen, rx, ry, turn, large, sweep, end)
        pen = end
      } while (more())
    } else if (word === "Z") {
      const first = now.points[0]
      line(now.points, pen, first)
      now.points.pop()
      now.closed = true
      pen = first
    } else {
      throw new Error(`A drawing uses "${word}", which the hand cannot read: ${d}`)
    }
  }
  return lines.filter((each) => each.points.length > 1)
}

/* ---------- geometry ---------- */

function lengths(points, closed) {
  const along = [0]
  for (let i = 1; i < points.length; i++)
    along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  const last = points[points.length - 1]
  const whole = closed ? along[along.length - 1] + Math.hypot(points[0][0] - last[0], points[0][1] - last[1]) : along[along.length - 1]
  return { along, whole }
}

/** Twice the area a ring encloses; its sign says which way round it runs. */
function area(ring) {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    sum += a[0] * b[1] - b[0] * a[1]
  }
  return sum
}

const facing = (ring, positive) => (area(ring) > 0 === positive ? ring : ring.slice().reverse())

function inside(ring, x, y) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]
    const b = ring[j]
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit
  }
  return hit
}

function nearestEdge(ring, x, y) {
  let best = Infinity
  for (const p of ring) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y))
  return best
}

/** The hand never quite follows the line it aimed for. */
function stray(points, closed, seed) {
  const { along, whole } = lengths(points, closed)
  const loops = (length) => (closed ? Math.max(2, Math.round(whole / length)) : 0)
  const reach = (length) => (closed ? whole / loops(length) : length)
  const bx = wander(`${seed}bx`, loops(BOW_LENGTH))
  const by = wander(`${seed}by`, loops(BOW_LENGTH))
  const tx = wander(`${seed}tx`, loops(TREMOR_LENGTH))
  const ty = wander(`${seed}ty`, loops(TREMOR_LENGTH))
  /* A short line has no room to bow. */
  const ease = Math.min(1, whole / 9)
  return points.map(([x, y], i) => {
    const s = along[i]
    return [
      x + ease * BOW * bx(s / reach(BOW_LENGTH)) + TREMOR * tx(s / reach(TREMOR_LENGTH)),
      y + ease * BOW * by(s / reach(BOW_LENGTH)) + TREMOR * ty(s / reach(TREMOR_LENGTH)),
    ]
  })
}

/** A line cut where it turns a corner, each piece stepped out evenly. `unbroken` is a closed line with no corner at all. */
function pieces(points, closed) {
  const n = points.length
  const turnAt = (i) => {
    const a = points[(i - 1 + n) % n]
    const b = points[i]
    const c = points[(i + 1) % n]
    const t = Math.atan2(
      (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]),
      (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]),
    )
    return Math.abs(t)
  }
  const corners = []
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) if (turnAt(i) > CORNER) corners.push(i)

  let runs
  if (!closed) {
    const cuts = [0, ...corners, n - 1]
    runs = cuts.slice(1).map((end, k) => points.slice(cuts[k], end + 1))
  } else if (corners.length === 0) {
    runs = [[...points, points[0]]]
  } else {
    const turned = [...points.slice(corners[0]), ...points.slice(0, corners[0])]
    const cuts = [...corners.map((c) => c - corners[0]), n]
    runs = cuts.slice(1).map((end, k) => [...turned.slice(cuts[k], end), turned[end % n]])
  }

  const unbroken = closed && corners.length === 0
  const stepped = runs.map((run) => {
    const { along, whole } = lengths(run, false)
    const count = Math.max(1, Math.round(whole / STEP))
    const even = []
    let k = 0
    for (let i = 0; i <= count; i++) {
      const s = (whole * i) / count
      while (k < along.length - 2 && along[k + 1] < s) k++
      const span = along[k + 1] - along[k] || 1
      const f = (s - along[k]) / span
      even.push([run[k][0] + (run[k + 1][0] - run[k][0]) * f, run[k][1] + (run[k + 1][1] - run[k][1]) * f])
    }
    return even
  })
  return { runs: stepped, unbroken }
}

const unit = (x, y) => {
  const l = Math.hypot(x, y) || 1
  return [x / l, y / l]
}

/** Which way the line is heading at each point of a piece. `ring` joins its end to its start. */
function headings(piece, ring) {
  const n = piece.length
  return piece.map((_, i) => {
    let a = piece[Math.max(0, i - 1)]
    let b = piece[Math.min(n - 1, i + 1)]
    if (ring && i === 0) a = piece[n - 2]
    if (ring && i === n - 1) b = piece[1]
    return unit(b[0] - a[0], b[1] - a[1])
  })
}

/* ---------- the crayon ---------- */

/** A shape set down by hand: turned a little about its own middle, and a little off its mark. */
function askew(points, rand) {
  const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length
  const cy = points.reduce((sum, p) => sum + p[1], 0) / points.length
  const turn = (rand() * 2 - 1) * SLANT
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  const dx = (rand() * 2 - 1) * DRIFT
  const dy = (rand() * 2 - 1) * DRIFT
  return points.map(([x, y]) => [cx + (x - cx) * cos - (y - cy) * sin + dx, cy + (x - cx) * sin + (y - cy) * cos + dy])
}

/** How far an edge is pushed out (or bitten in) at each point along it: the crayon's rough side on the paper's grain. */
function roughness(seed, loops, rand) {
  const grain = wander(`${seed}g`, loops(GRAIN_LENGTH))
  const tooth = wander(`${seed}t`, loops(TOOTH_LENGTH))
  const bite = wander(`${seed}b`, loops(BITE_LENGTH))
  return (s, reach) => {
    const bitten = Math.max(0, bite(s / reach(BITE_LENGTH)) - 0.5) / 0.5
    return (
      GRAIN * grain(s / reach(GRAIN_LENGTH)) + TOOTH * tooth(s / reach(TOOTH_LENGTH)) + JITTER * (rand() * 2 - 1) - BITE * bitten * bitten
    )
  }
}

/** A line traced with the crayon: the rings that bound its ink. */
function trace(points, closed, width, seed, rand) {
  /* A ring with no corner is drawn as a hand draws a circle: once round and
     a little further, so the end runs over the start without quite meeting it. */
  if (closed && pieces(points, true).unbroken) {
    const extra = Math.max(2, Math.round(OVERLAP / DENSE))
    points = [...points, ...points.slice(0, extra)]
    closed = false
  }
  const strayed = stray(points, closed, seed)
  const { runs, unbroken: smoothRing } = pieces(strayed, closed)
  const half = width / 2
  const whole = runs.reduce((sum, run) => sum + lengths(run, false).whole, 0)
  const loops = (length) => (closed ? Math.max(2, Math.round(whole / length)) : 0)
  const reach = (length) => (closed ? whole / loops(length) : length)
  const pressure = wander(`${seed}p`, loops(PRESSURE_LENGTH))
  const edge = (side) => {
    const rough = roughness(`${seed}${side}`, loops, rand)
    return (s) => rough(s, reach)
  }
  const grainL = edge("l")
  const grainR = edge("r")
  const reachOf = (s, grain) => Math.max(half * 0.35, half * (1 + PRESSURE * pressure(s / reach(PRESSURE_LENGTH))) + grain(s))

  const left = []
  const right = []
  const middle = []
  let s = 0
  let before = null

  runs.forEach((run, r) => {
    const heads = headings(run, smoothRing)
    const last = smoothRing ? run.length - 1 : run.length
    for (let i = 0; i < last; i++) {
      const [x, y] = run[i]
      const [tx, ty] = heads[i]
      const nx = -ty
      const ny = tx
      if (i > 0) s += Math.hypot(x - run[i - 1][0], y - run[i - 1][1])

      /* Turning a corner: the outside of the turn is rounded off. */
      if (i === 0 && before) fan(before, [tx, ty], [x, y], s)

      const l = reachOf(s, grainL)
      const rr = reachOf(s, grainR)
      left.push([x + nx * l, y + ny * l])
      right.push([x - nx * rr, y - ny * rr])
      middle.push({ x, y, nx, ny, l, r: rr, tx, ty })
    }
    before = heads[run.length - 1]
    if (closed && !smoothRing && r === runs.length - 1) fan(before, headings(runs[0], false)[0], runs[0][0], s)
  })

  function fan(from, to, [x, y], at) {
    const turn = Math.atan2(from[0] * to[1] - from[1] * to[0], from[0] * to[0] + from[1] * to[1])
    const outer = turn > 0 ? right : left
    const sign = turn > 0 ? -1 : 1
    const grain = turn > 0 ? grainR : grainL
    const count = Math.ceil((Math.abs(turn) * half) / STEP)
    for (let k = 1; k < count; k++) {
      const a = (turn * k) / count
      const hx = from[0] * Math.cos(a) - from[1] * Math.sin(a)
      const hy = from[0] * Math.sin(a) + from[1] * Math.cos(a)
      const far = reachOf(at, grain)
      outer.push([x + sign * -hy * far, y + sign * hx * far])
    }
  }

  if (closed) {
    const [outer, inner] = Math.abs(area(left)) > Math.abs(area(right)) ? [left, right] : [right, left]
    return { rings: [facing(outer, true), facing(inner, false)], middle }
  }

  /* An open line ends in the blunt round of the crayon's tip. */
  const cap = (m, forward) => {
    const points = []
    const count = Math.max(2, Math.ceil((Math.PI * half) / STEP))
    for (let k = 1; k < count; k++) {
      const a = (Math.PI * k) / count
      const far = (forward ? m.l + (m.r - m.l) * (k / count) : m.r + (m.l - m.r) * (k / count)) * (0.94 + 0.1 * rand())
      const side = forward ? 1 : -1
      points.push([
        m.x + side * (m.nx * Math.cos(a) + m.tx * Math.sin(a)) * far,
        m.y + side * (m.ny * Math.cos(a) + m.ty * Math.sin(a)) * far,
      ])
    }
    return points
  }
  const ring = [...left, ...cap(middle[middle.length - 1], true), ...right.reverse(), ...cap(middle[0], false)]
  return { rings: [facing(ring, true)], middle }
}

/** A shape coloured in (or left as a hole): the ring of its rough edge. */
function colour(points, seed, rand) {
  const strayed = stray(points, true, seed)
  const { runs } = pieces(strayed, true)
  const ring = runs.flatMap((run) => run.slice(0, -1))
  const { along, whole } = lengths(ring, true)
  const loops = (length) => Math.max(2, Math.round(whole / length))
  const reach = (length) => whole / loops(length)
  const rough = roughness(seed, loops, rand)
  const outward = area(ring) > 0 ? 1 : -1
  const n = ring.length
  return ring.map(([x, y], i) => {
    const a = ring[(i - 1 + n) % n]
    const b = ring[(i + 1) % n]
    const [tx, ty] = unit(b[0] - a[0], b[1] - a[1])
    const push = outward * rough(along[i], reach)
    return [x + ty * push, y - tx * push]
  })
}

/** A fleck of paper the crayon skipped: `size` across, and `long` times that along the way the crayon was going. */
function fleck(x, y, size, long, [tx, ty], rand) {
  const ring = []
  const turn = rand() * Math.PI
  const count = long > 1.6 ? 7 : 5
  for (let k = 0; k < count; k++) {
    const a = turn + (k / count) * Math.PI * 2
    const far = size * (0.6 + 0.8 * rand())
    const u = Math.cos(a) * far * long
    const v = Math.sin(a) * far
    ring.push([x + tx * u - ty * v, y + ty * u + tx * v])
  }
  return facing(ring, false)
}

/* ---------- writing it out ---------- */

/** A ring as a smooth closed curve through whole numbers: each point bends the curve, as in a quadratic B-spline. */
function write(ring) {
  const p = ring.map(([x, y]) => [x * SCALE, y * SCALE])
  const n = p.length
  if (n < 3) return ""
  const start = [Math.round((p[0][0] + p[1][0]) / 2), Math.round((p[0][1] + p[1][1]) / 2)]
  /* The first bend is written in full; each one after it mirrors the bend
     before, so only where the curve arrives has to be written. Each arrival
     is chosen so that the mirrored bend lands on the ring's next point. */
  let bend = [Math.round(p[1][0]), Math.round(p[1][1])]
  let at = start
  const pair = (x, y) => `${x}${y < 0 ? "" : " "}${y}`
  let d = `M${pair(start[0], start[1])}`
  const steps = []
  for (let k = 1; k <= n; k++) {
    const next = p[(k + 1) % n]
    const arrive = k === n ? start : [Math.round((bend[0] + next[0]) / 2), Math.round((bend[1] + next[1]) / 2)]
    if (k === 1)
      d += `q${pair(bend[0] - at[0], bend[1] - at[1])}${arrive[0] - at[0] < 0 ? "" : " "}${pair(arrive[0] - at[0], arrive[1] - at[1])}t`
    else steps.push(pair(arrive[0] - at[0], arrive[1] - at[1]))
    bend = [2 * arrive[0] - bend[0], 2 * arrive[1] - bend[1]]
    at = arrive
  }
  return d + steps.reduce((all, step, i) => all + (i > 0 && !step.startsWith("-") ? " " : "") + step, "") + "z"
}

/**
 * One icon's outline, for the `d` of a single filled path in a box of BOX by BOX.
 *
 * `shapes` is what scripts/icons/drawings.mjs lists for the icon: each has a
 * `kind` ("line", "fill" or "hole"), a path `d` on the 24 grid, for a line
 * its `width`, and `move`, the six numbers of a matrix to place it with.
 */
export function draw(name, shapes) {
  const rand = stream(hash(name))
  const rings = []
  const flecks = []
  const holes = []
  const fills = []

  shapes.forEach((shape, index) => {
    const place = shape.move
      ? ([x, y]) => [shape.move[0] * x + shape.move[2] * y + shape.move[4], shape.move[1] * x + shape.move[3] * y + shape.move[5]]
      : (p) => p
    read(shape.d).forEach((each, part) => {
      const seed = `${name}/${index}/${part}`
      const points = askew(each.points.map(place), stream(hash(`${seed}askew`)))

      if (shape.kind === "line") {
        const width = shape.width ? shape.width * HEAVY : WIDTH
        const { rings: traced, middle } = trace(points, each.closed, width, seed, rand)
        rings.push(...traced)
        /* Paper shows through along a stroke, in streaks the way the crayon went. */
        const count = Math.round((middle.length * STEP * width) / 9 + rand() * 0.8)
        for (let k = 0; k < count; k++) {
          const m = middle[Math.floor(rand() * middle.length)]
          const size = 0.09 + 0.1 * rand()
          const off = (rand() * 2 - 1) * Math.max(0, Math.min(m.l, m.r) * 0.72 - size * 1.4)
          flecks.push(fleck(m.x + m.nx * off, m.y + m.ny * off, size, 1 + 2.4 * rand(), [m.tx, m.ty], rand))
        }
        return
      }

      if (!each.closed) throw new Error(`${name}: a ${shape.kind} has to be a closed shape (end it with Z).`)
      const ring = colour(points, seed, rand)
      rings.push(facing(ring, shape.kind === "fill"))

      if (shape.kind === "fill") fills.push(ring)
      else holes.push(ring)
    })
  })

  /* Paper shows through a coloured shape too, but never where a hole already is: a fleck there would be a spot of ink. */
  for (const ring of fills) {
    const xs = ring.map((p) => p[0])
    const ys = ring.map((p) => p[1])
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    const count = Math.min(22, Math.round(Math.abs(area(ring)) / 2 / 6 + rand() * 0.8))
    const way = rand() * Math.PI
    for (let k = 0, tries = 0; k < count && tries < 300; tries++) {
      const x = box[0] + rand() * (box[2] - box[0])
      const y = box[1] + rand() * (box[3] - box[1])
      if (!inside(ring, x, y) || nearestEdge(ring, x, y) < 0.75) continue
      if (holes.some((gap) => inside(gap, x, y) || nearestEdge(gap, x, y) < 0.75)) continue
      /* A shape is coloured in with strokes that all lean one way, more or less. */
      const lean = way + (rand() - 0.5) * 0.7
      flecks.push(fleck(x, y, 0.09 + 0.12 * rand(), 1 + 2.2 * rand(), [Math.cos(lean), Math.sin(lean)], rand))
      k++
    }
  }

  return [...rings, ...flecks].map(write).join("")
}
