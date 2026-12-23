/* Draws the studio's icons: `npm run icons`.

   Reads what each icon is made of (scripts/icons/drawings.mjs), draws it
   with the crayon hand (scripts/icons/hand.mjs), and writes one small file
   per icon to components/icons/drawn, plus the list that names them all
   (components/icons/drawn/index.ts). Those files are written here and
   nowhere else: change a drawing, not its file.

   The larger drawings that move (scripts/icons/scenes.mjs) are drawn by
   the same hand, part by part, each to the one file its scene names.

   `npm run icons -- --sheet <file.svg>` writes every icon to one picture
   instead, large and at the sizes the studio shows them, to look them over. */

import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { drawings } from "./icons/drawings.mjs"
import { BOX, GRID, draw } from "./icons/hand.mjs"
import { scenes } from "./icons/scenes.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const out = join(root, "components/icons/drawn")

const names = Object.keys(drawings).sort()
const paths = Object.fromEntries(names.map((name) => [name, draw(name, drawings[name])]))
const file = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()

const sheet = process.argv.indexOf("--sheet")
if (sheet > -1) {
  const to = process.argv[sheet + 1]
  if (!to) throw new Error("Say where to write the sheet: --sheet <file.svg>")
  const only = process.argv.slice(sheet + 2)
  const shown = only.length ? names.filter((name) => only.some((word) => name.toLowerCase().includes(word.toLowerCase()))) : names
  const columns = Math.min(shown.length, 8)
  const cell = 150
  const rows = Math.ceil(shown.length / columns)
  const icon = (name, x, y, size) =>
    `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 ${BOX} ${BOX}"><path d="${paths[name]}"/></svg>`
  const cells = shown.map((name, i) => {
    const x = (i % columns) * cell
    const y = Math.floor(i / columns) * cell
    return (
      `<rect x="${x + 4}" y="${y + 4}" width="${cell - 8}" height="${cell - 8}" rx="6" fill="#f7f5f0"/>` +
      icon(name, x + 14, y + 12, 72) +
      icon(name, x + 96, y + 14, 24) +
      icon(name, x + 100, y + 46, 16) +
      icon(name, x + 96, y + 70, 20) +
      `<text x="${x + cell / 2}" y="${y + cell - 22}" font-family="Helvetica" font-size="11" text-anchor="middle" fill="#555">${name}</text>` +
      `<text x="${x + cell / 2}" y="${y + cell - 10}" font-family="Helvetica" font-size="9" text-anchor="middle" fill="#999">${paths[name].length}</text>`
    )
  })
  writeFileSync(
    to,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${columns * cell}" height="${rows * cell}" fill="#1b1b1b"><rect width="100%" height="100%" fill="#fff"/>${cells.join("")}</svg>`,
  )
  const total = shown.reduce((sum, name) => sum + paths[name].length, 0)
  console.log(`${shown.length} icons on ${to}, ${Math.round(total / shown.length)} characters each on average.`)
  process.exit(0)
}

const NOTE = "/* Drawn by `npm run icons` from scripts/icons/drawings.mjs. Change the drawing there, not here. */\n"

mkdirSync(out, { recursive: true })
for (const old of readdirSync(out)) rmSync(join(out, old))

for (const name of names) {
  writeFileSync(
    join(out, `${file(name)}.tsx`),
    `${NOTE}import { drawn, type IconProps } from "@/components/icons/icon"\n\nconst d =\n  "${paths[name]}"\n\nexport const ${name}Icon = (props: IconProps) => drawn(d, props)\n`,
  )
}
writeFileSync(join(out, "index.ts"), NOTE + names.map((name) => `export { ${name}Icon } from "./${file(name)}"\n`).join(""))

/* A scene: the size of its picture, and the outline of each part, by name. */
for (const [to, scene] of Object.entries(scenes)) {
  const [width, height] = scene.size.map((side) => (side * BOX) / GRID)
  const parts = Object.keys(scene.parts)
  writeFileSync(
    join(root, to),
    `/* Drawn by \`npm run icons\` from scripts/icons/scenes.mjs. Change the drawing there, not here. */\n` +
      `export const size = { width: ${width}, height: ${height} } as const\n\n` +
      parts.map((name) => `const ${name} =\n  "${draw(`${to}/${name}`, scene.parts[name])}"\n`).join("") +
      `\nexport const parts = {\n${parts.map((name) => `  ${name},\n`).join("")}}\n`,
  )
}

console.log(`${names.length} icons drawn to components/icons/drawn, and ${Object.keys(scenes).length} scene.`)
