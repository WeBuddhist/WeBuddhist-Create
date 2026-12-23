import type { ReactNode } from "react"
import { createFormatter, createTranslator } from "next-intl"

import { parts, type Messages } from "@/messages"

import clipper from "@/messages/en/clipper.json"
import common from "@/messages/en/common.json"
import credits from "@/messages/en/credits.json"
import docs from "@/messages/en/docs.json"
import home from "@/messages/en/home.json"
import legal from "@/messages/en/legal.json"
import library from "@/messages/en/library.json"
import login from "@/messages/en/login.json"
import publish from "@/messages/en/publish.json"
import script from "@/messages/en/script.json"
import storybook from "@/messages/en/storybook.json"
import studio from "@/messages/en/studio.json"

/* The studio's English, for tests. In the app a component gets its words
   from next-intl, which gets the language from the address and the words
   from messages/ (i18n/request.ts). A test has neither an address nor a
   provider, so tests/setup.ts stands these in for next-intl's hooks and
   server functions: every component renders in English, with the real
   messages, and a test reads the same words a creator would. */
export const english: Messages = { clipper, common, credits, docs, home, legal, library, login, publish, script, storybook, studio }

// A part named in messages/index.ts and not handed over above would render as its keys.
for (const part of parts) if (!(part in english)) throw new Error(`tests/messages.ts leaves out messages/en/${part}.json`)

// A missing message throws in a test, where in the app it would show its key.
const onError = (error: Error) => {
  throw error
}

type Namespace = Parameters<typeof createTranslator<Messages>>[0]["namespace"]

/** What useTranslations and getTranslations return, in English. */
export const translator = (namespace?: string) =>
  createTranslator({ locale: "en", messages: english, namespace: namespace as Namespace, onError })

export const formatter = () => createFormatter({ locale: "en", timeZone: "UTC", onError })

/** Stands in for a provider: the mocked hooks need none. */
export const Passthrough = ({ children }: { children?: ReactNode }) => children
