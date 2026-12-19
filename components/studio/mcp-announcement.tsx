import { PlugsConnectedIcon } from "@/components/icons"

/* The news at the foot of the sidebar: the WeBuddhist library is coming to
   whatever assistant someone already writes in, over MCP. A small card on
   the blueprint paper, in the brand's Deep Plum (the blueprint tokens,
   app/globals.css): the plug inked in a square, the name with "Soon" the
   way the tools still to come say it, and one line on what it is. Behind
   it, a field of monospace characters shaded the way ASCII art is, since
   the thing is for the terminal and the chat window and is still on the
   drawing board. It is news, not a thing to do, so it offers nothing to
   press. */

/* The shading: blank toward the words, thickening to the right, the way
   ASCII art shades a picture with ` .:`. It is drawn once, from a fixed
   seed, so every render agrees on every character. The block hangs from
   the bottom right corner and is wider than the sidebar, so a narrower
   card only loses its blank side; the mask keeps it off the left part of
   the card, so the words sit on clear paper and stay easy to read. */
const COLUMNS = 60
const ROWS = 10
const shades = " .:"

/* mulberry32: small, and the same number sequence everywhere. */
function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function drawSheet() {
  const next = seeded(2026)
  const rows: string[] = []
  for (let y = 0; y < ROWS; y++) {
    let row = ""
    for (let x = 0; x < COLUMNS; x++) {
      /* Mostly across, a little down. */
      const depth = (0.7 * x) / (COLUMNS - 1) + (0.3 * y) / (ROWS - 1)
      const shade = depth + (next() - 0.5) * 0.5
      row += shades[shade < 0.5 ? 0 : shade < 0.78 ? 1 : 2]
    }
    rows.push(row)
  }
  return rows.join("\n")
}

const sheet = drawSheet()

export function McpAnnouncement() {
  return (
    <section
      aria-labelledby="mcp-title"
      className="relative isolate mb-2 flex gap-3 overflow-hidden rounded-lg border border-blueprint-line bg-blueprint p-3 text-blueprint-ink"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_right,transparent_60%,black)]">
        <pre className="absolute right-0 bottom-0 font-mono text-[10px] leading-3 text-blueprint-ink/30 select-none">{sheet}</pre>
      </div>

      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center bg-blueprint-ink text-blueprint">
        <PlugsConnectedIcon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center gap-2">
          <h2 id="mcp-title" className="truncate text-sm leading-5 font-semibold">
            WB MCP
          </h2>
          <span className="sr-only">, coming soon</span>
          <span
            aria-hidden
            className="ms-auto shrink-0 rounded-sm border border-blueprint-ink/30 bg-blueprint px-1.5 py-px text-[0.6875rem] leading-4 font-medium whitespace-nowrap"
          >
            Soon
          </span>
        </div>
        <p className="text-xs leading-normal text-pretty text-blueprint-ink/80">
          The WeBuddhist library, in the assistant you already use.
        </p>
      </div>
    </section>
  )
}
