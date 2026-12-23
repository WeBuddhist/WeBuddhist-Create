import { defaultLocale, type Locale } from "@/i18n/locales"

/* Everything the studio says, by language and by part of the studio:
   messages/<locale>/<part>.json. English (messages/en/) is the original
   and the shape every other language follows; a line a language does not
   have yet is shown in English, never as a blank or a key.

   A part is one file so that the people working on one tool change one
   file. Adding a part is a name here and a file of that name in each
   language's folder. */
export const parts = [
  "common",
  "home",
  "login",
  "legal",
  "docs",
  "studio",
  "library",
  "script",
  "storybook",
  "publish",
  "clipper",
  "credits",
] as const

export type Part = (typeof parts)[number]

/** The messages' shape, read from the English files: a key that is not
    there does not compile (global.d.ts hands this to next-intl). */
export type Messages = {
  common: typeof import("./en/common.json")
  home: typeof import("./en/home.json")
  login: typeof import("./en/login.json")
  legal: typeof import("./en/legal.json")
  docs: typeof import("./en/docs.json")
  studio: typeof import("./en/studio.json")
  library: typeof import("./en/library.json")
  script: typeof import("./en/script.json")
  storybook: typeof import("./en/storybook.json")
  publish: typeof import("./en/publish.json")
  clipper: typeof import("./en/clipper.json")
  credits: typeof import("./en/credits.json")
}

type Tree = { [key: string]: string | Tree }

/** `over` laid on `under`: every line of `under` that `over` lacks stays. */
export function layer(under: Tree, over: Tree): Tree {
  const result: Tree = { ...under }
  for (const [key, value] of Object.entries(over)) {
    const below = result[key]
    result[key] = typeof value === "object" && typeof below === "object" ? layer(below, value) : value
  }
  return result
}

async function read(locale: Locale): Promise<Tree> {
  const files = await Promise.all(parts.map(async (part) => [part, (await import(`./${locale}/${part}.json`)).default as Tree] as const))
  return Object.fromEntries(files)
}

/** A language's messages, with English under any line it does not have. */
export async function loadMessages(locale: Locale): Promise<Messages> {
  const english = await read(defaultLocale)
  if (locale === defaultLocale) return english as Messages
  return layer(english, await read(locale)) as Messages
}

/** Only some parts of a language's messages: what a layout hands the
    browser, so a page carries the words it can show and no others. */
export function pick<Chosen extends Part>(messages: Messages, chosen: readonly Chosen[]): Pick<Messages, Chosen> {
  return Object.fromEntries(chosen.map((part) => [part, messages[part]])) as Pick<Messages, Chosen>
}
