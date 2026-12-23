import type { ReactNode } from "react"
import { vi } from "vitest"

import { TEST_DATABASE_URL, testDatabaseName } from "./database"

// lib/db reads DATABASE_URL when it is first used. In a test run that is
// always the test database, whatever the shell or .env.local says.
testDatabaseName()
process.env.DATABASE_URL = TEST_DATABASE_URL
// A fixed key, for tests only: 32 bytes of 0x07.
process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64")
// Tests never talk to AWS. Storage is pointed at tests/fake-s3.ts by the
// tests that need it, and is otherwise not configured.
for (const name of ["AWS_ACCESS_KEY", "AWS_SECRET_KEY", "AWS_REGION", "AWS_BUCKET_NAME", "AWS_BUCKET_OWNER", "AWS_ENDPOINT_URL"]) {
  delete process.env[name]
}

// Tests never talk to a real network either. A request that no test stood
// in for (stubFetch in tests/http.ts) fails here, by name, before it leaves
// the machine. This is set plainly, not with vi.stubGlobal, so it is what
// vi.unstubAllGlobals() puts back.
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return realFetch(input, init)
  throw new Error(
    `Tests never talk to a real network: nothing stands in for ${init?.method ?? "GET"} ${url.origin}${url.pathname} (see stubFetch in tests/http.ts)`,
  )
}) as typeof fetch

// The app knows only real networks. For a test run the pretend one
// (tests/sandbox-network.ts) is added to both halves of the registry, so
// posts can be validated for it and the worker can "send" them.
vi.mock("@/lib/publish/registry", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/publish/registry")>()
  const { sandboxRules } = await import("./sandbox-network")
  return { ...real, getRules: (network: string) => (network === sandboxRules.id ? sandboxRules : real.getRules(network)) }
})
vi.mock("@/lib/publish/adapters", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/publish/adapters")>()
  const { sandboxAdapter } = await import("./sandbox-network")
  return { ...real, getAdapter: (network: string) => (network === sandboxAdapter.id ? sandboxAdapter : real.getAdapter(network)) }
})

// The studio's words come through next-intl, which wants a language from
// the address and a provider around the page. Tests have neither, so its
// hooks and server functions answer in English from the real messages
// (tests/messages.ts), and its links are Next's own.
vi.mock("next-intl", async (importOriginal) => {
  const real = await importOriginal<typeof import("next-intl")>()
  // Read at call time, not taken apart here: tests/messages.ts imports
  // next-intl itself, so when next-intl/server is loaded first this runs
  // while that file is only half made, and its exports are not there yet.
  const words = await import("./messages")
  return {
    ...real,
    useTranslations: (namespace?: string) => words.translator(namespace),
    useFormatter: () => words.formatter(),
    useLocale: () => "en",
    useMessages: () => words.english,
    NextIntlClientProvider: (props: { children?: ReactNode }) => words.Passthrough(props),
  }
})
vi.mock("next-intl/server", async () => {
  const { english, formatter, translator } = await import("./messages")
  const namespaceOf = (from?: string | { namespace?: string }) => (typeof from === "string" ? from : from?.namespace)
  return {
    getTranslations: async (from?: string | { namespace?: string }) => translator(namespaceOf(from)),
    getFormatter: async () => formatter(),
    getLocale: async () => "en",
    getMessages: async () => english,
    setRequestLocale: () => {},
  }
})
vi.mock("@/i18n/navigation", async () => {
  const { default: Link } = await import("next/link")
  const navigation = await import("next/navigation")
  return {
    Link,
    usePathname: () => navigation.usePathname(),
    useRouter: () => navigation.useRouter(),
    redirect: ({ href }: { href: string }) => navigation.redirect(href),
    getPathname: ({ href }: { href: string }) => href,
  }
})
