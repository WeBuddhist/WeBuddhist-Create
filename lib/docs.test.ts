import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

import { DOCS_CONNECT_PATH, connects } from "@/components/docs/networks"
import { defaultLocale, locales } from "@/i18n/locales"
import { connectProblems } from "@/lib/publish/connect-problems"
import { allRules } from "@/lib/publish/registry"
import { site } from "@/lib/site"

/* The docs are files (content/docs), and nothing compiles them here: the
   build does that. What can go wrong without the build noticing is checked
   here, from the files as text: a network or a message the docs do not
   cover, a page its folder's menu leaves out, and a link to a page or a
   heading that is not there.

   A page is written in English, and its translation is a file beside it
   with the language before the ending: facebook.mdx and facebook.hi.mdx
   (lib/docs.ts). The English pages are checked as before; a translation
   is checked against its English page. */

const root = join(process.cwd(), "content/docs")

/** Every file under content/docs, as a path from it. */
function files(dir = root): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [relative(root, path)]
  })
}

const others = locales.filter((locale) => locale !== defaultLocale)
const translated = new RegExp(`\\.(${others.join("|")})\\.(mdx|json)$`)
/** The language a file is a translation into, or null for an English file. */
const languageOf = (file: string) => file.match(translated)?.[1] ?? null
/** The English file a translation is of. */
const original = (file: string) => file.replace(translated, ".$2")

const pages = files().filter((file) => file.endsWith(".mdx") && !languageOf(file))
const translations = files().filter((file) => languageOf(file))
const read = (file: string) => readFileSync(join(root, file), "utf8")

/** A page's address: publish/connect/index.mdx is /docs/publish/connect. */
const address = (file: string) => {
  const path = file.replace(/\.mdx$/, "").replace(/(^|\/)index$/, "")
  return path ? `${site.docsHref}/${path}` : site.docsHref
}

/** The id a heading is given, the way the build's slugger makes it. */
const slug = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s/g, "-")

/** The ids of a page's headings. A heading can name its own, "## Title [#id]": a translation does, to keep the English one. */
const headings = (file: string) =>
  [...read(file).matchAll(/^#{2,4} (.+)$/gm)].map((match) => match[1].match(/\[#([^\]]+)\]\s*$/)?.[1] ?? slug(match[1]))

/** The addresses a page links to. */
const linksOf = (file: string) => [...read(file).matchAll(/(?:\]\(|href=")(\/docs[^)"\s]*)/g)].map((match) => match[1])

describe("the docs about connecting", () => {
  it("have a page and a line for every network", () => {
    const menu = JSON.parse(read("publish/connect/meta.json")).pages as string[]
    for (const rules of allRules) {
      expect(pages, `${rules.name} has no page`).toContain(`publish/connect/${rules.id}.mdx`)
      expect(menu, `${rules.name} is not in the menu`).toContain(rules.id)
      expect(connects[rules.id], `${rules.name} has no line in components/docs/networks.ts`).toBeTruthy()
    }
    expect(Object.keys(connects).sort()).toEqual(allRules.map((rules) => rules.id).sort())
    expect(address("publish/connect/index.mdx")).toBe(DOCS_CONNECT_PATH)
  })

  it("explain every message the Accounts page can show", () => {
    const troubleshooting = read("publish/connect/troubleshooting.mdx")
    for (const code of Object.keys(connectProblems)) {
      expect(troubleshooting, `no section for "${code}"`).toContain(`<Message code="${code}"`)
    }
  })

  it("only draw messages the studio has", () => {
    for (const page of pages) {
      for (const [, code] of read(page).matchAll(/<Message code="([^"]+)"/g)) {
        expect(Object.keys(connectProblems), `${page} draws "${code}"`).toContain(code)
      }
    }
  })
})

describe("the docs' menus", () => {
  const folders = files().filter((file) => file.endsWith("meta.json"))
  const english = (name: string) => !languageOf(name)

  it("list every page in its folder, and nothing that is not there", () => {
    for (const meta of folders) {
      const folder = meta.replace(/\/?meta\.json$/, "")
      const listed = JSON.parse(read(meta)).pages as string[]
      const present = readdirSync(join(root, folder))
        .filter((name) => name !== "meta.json" && english(name))
        .map((name) => name.replace(/\.mdx$/, ""))
      expect(listed.toSorted(), `content/docs/${meta}`).toEqual(present.toSorted())
    }
  })

  it("exist for every folder", () => {
    for (const page of pages) {
      const folder = page.includes("/") ? page.slice(0, page.lastIndexOf("/")) : ""
      expect(existsSync(join(root, folder, "meta.json")), `content/docs/${folder} has no meta.json`).toBe(true)
    }
  })
})

describe("links in the docs", () => {
  const byAddress = new Map(pages.map((page) => [address(page), page]))

  it("lead to pages and headings that exist", () => {
    for (const page of pages) {
      for (const link of linksOf(page)) {
        const [path, anchor] = link.split("#")
        const target = byAddress.get(path)
        expect(target, `${page} links to ${link}`).toBeDefined()
        if (anchor && target) expect(headings(target), `${page} links to ${link}`).toContain(anchor)
      }
    }
  })

  it("give every page a title and a description", () => {
    for (const page of pages) {
      const front = read(page).match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ""
      expect(front, `${page} has no title`).toMatch(/^title: .+$/m)
      expect(front, `${page} has no description`).toMatch(/^description: .+$/m)
    }
  })
})

describe("the docs in other languages", () => {
  it("are translations of a page or a menu that exists", () => {
    for (const file of translations) expect(existsSync(join(root, original(file))), `content/docs/${file}`).toBe(true)
  })

  it("keep every heading's id, so that a link to a heading works in each language", () => {
    for (const file of translations.filter((file) => file.endsWith(".mdx"))) {
      expect(headings(file), `content/docs/${file}`).toEqual(headings(original(file)))
    }
  })

  it("link to the same pages and draw the same messages as the English page", () => {
    const messages = (file: string) => [...read(file).matchAll(/<Message code="([^"]+)"/g)].map((match) => match[1])
    for (const file of translations.filter((file) => file.endsWith(".mdx"))) {
      expect(linksOf(file).toSorted(), `content/docs/${file}`).toEqual(linksOf(original(file)).toSorted())
      expect(messages(file), `content/docs/${file}`).toEqual(messages(original(file)))
    }
  })

  it("have a title and a description", () => {
    for (const file of translations.filter((file) => file.endsWith(".mdx"))) {
      const front = read(file).match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ""
      expect(front, `${file} has no title`).toMatch(/^title: .+$/m)
      expect(front, `${file} has no description`).toMatch(/^description: .+$/m)
    }
  })

  it("list the same pages in a folder's menu", () => {
    for (const file of translations.filter((file) => file.endsWith(".json"))) {
      expect(JSON.parse(read(file)).pages, `content/docs/${file}`).toEqual(JSON.parse(read(original(file))).pages)
    }
  })
})
