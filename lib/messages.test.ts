import { readFileSync } from "node:fs"
import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser"
import { describe, expect, test } from "vitest"

import { defaultLocale, locales } from "@/i18n/locales"
import { parts } from "@/messages"

/* The four languages' words, held together. English (messages/en/) is the
   original; TypeScript checks the code against it. Nothing checks the
   other languages against English but this: a line that was added to
   English and not to Hindi would be shown to a Hindi reader in English,
   and a translation that names an argument differently would show a
   blank where a number belongs. */

type Tree = { [key: string]: string | Tree }

const read = (locale: string, part: string) =>
  JSON.parse(readFileSync(new URL(`../messages/${locale}/${part}.json`, import.meta.url), "utf8")) as Tree

/** Every line of a file, by its path: "composer.schedule.confirm". */
function lines(tree: Tree, under = ""): Map<string, string> {
  const found = new Map<string, string>()
  for (const [key, value] of Object.entries(tree)) {
    const path = under ? `${under}.${key}` : key
    if (typeof value === "string") found.set(path, value)
    else for (const [inner, text] of lines(value, path)) found.set(inner, text)
  }
  return found
}

/** What a message asks its caller for: each argument and each tag, by name. */
function asks(message: string): string[] {
  const found = new Set<string>()
  const walk = (elements: MessageFormatElement[]) => {
    for (const element of elements) {
      if (element.type === TYPE.literal || element.type === TYPE.pound) continue
      if (element.type === TYPE.tag) {
        found.add(`<${element.value}>`)
        walk(element.children)
        continue
      }
      // By name only: where English needs a plural, another language may write the bare number.
      found.add(element.value)
      if (element.type === TYPE.plural || element.type === TYPE.select)
        for (const option of Object.values(element.options)) walk(option.value)
    }
  }
  walk(parse(message))
  return [...found].sort()
}

const others = locales.filter((locale) => locale !== defaultLocale)

describe.each(parts)("messages: %s", (part) => {
  const english = lines(read(defaultLocale, part))

  test("the English lines are well formed", () => {
    for (const [path, text] of english) expect(() => parse(text), `${part}.${path}`).not.toThrow()
  })

  test.each(others)("%s has every line English has, and no other", (locale) => {
    expect([...lines(read(locale, part)).keys()]).toEqual([...english.keys()])
  })

  test.each(others)("%s asks for the same arguments and tags as English", (locale) => {
    const theirs = lines(read(locale, part))
    for (const [path, text] of english) {
      const translated = theirs.get(path)
      if (translated === undefined) continue
      expect(translated.trim(), `${locale} ${part}.${path} is empty`).not.toBe("")
      expect(asks(translated), `${locale} ${part}.${path}`).toEqual(asks(text))
    }
  })
})
