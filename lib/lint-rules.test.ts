import { ESLint } from "eslint"
import { describe, expect, it } from "vitest"

/* The studio's design rules, as the linter enforces them (eslint/studio.mjs,
   switched on in eslint.config.mjs). Each case is a mistake the rule is
   there to catch, written as if it were a file in the project, so a change
   to the config that stops a rule from applying fails here. */

const eslint = new ESLint()

/** The studio's own complaints about `code`, were it the file at `path`. */
async function lint(path: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath: path })
  return result.messages
    .filter((message) => message.ruleId?.startsWith("studio/") || message.ruleId === "no-restricted-syntax")
    .map((message) => message.message)
}

const refuses = async (path: string, code: string, saying: RegExp) => {
  const messages = await lint(path, code)
  expect(messages, `${path} should be refused`).toHaveLength(1)
  expect(messages[0]).toMatch(saying)
}
const allows = async (path: string, code: string) => expect(await lint(path, code), `${path} should be allowed`).toEqual([])

describe("a Server Action finds out who is calling first", () => {
  const action = (body: string) =>
    `"use server"\nimport { assertUser } from "@/lib/auth"\nexport async function renameAction(id: string) {\n${body}\n}\n`

  it("is allowed when its first statement is assertUser", async () => {
    await allows("app/studio/x/actions.ts", action("const user = await assertUser()\nreturn { ok: true, user, id }"))
    await allows("app/studio/x/actions.ts", action("await assertUser()\nreturn { ok: true, id }"))
  })

  it("is refused when it does not, or does something else first", async () => {
    await refuses("app/studio/x/actions.ts", action("return { ok: true, id }"), /assertUser/)
    await refuses(
      "app/studio/x/actions.ts",
      action("const parsed = id.trim()\nconst user = await assertUser()\nreturn { ok: true, user, parsed }"),
      /first statement/,
    )
    await refuses(
      "app/studio/x/actions.ts",
      `"use server"\nexport const renameAction = async (id: string) => ({ ok: true, id })\n`,
      /assertUser/,
    )
  })

  it("is refused when the rule cannot see it, and wherever the action is written", async () => {
    await refuses("app/studio/x/actions.ts", `"use server"\nimport { rename } from "@/lib/x"\nexport { rename }\n`, /where it is defined/)
    await refuses(
      "app/studio/x/page.tsx",
      `export default function Page() {\n  async function save() {\n    "use server"\n    return 1\n  }\n  return save\n}\n`,
      /assertUser/,
    )
  })

  it("leaves a file's types and its helpers alone", async () => {
    await allows(
      "app/studio/x/actions.ts",
      `"use server"\nexport type Result = { ok: boolean }\nfunction helper() { return 1 }\nexport async function a() {\n  await assertUser()\n  return helper()\n}\ndeclare function assertUser(): Promise<void>\n`,
    )
  })
})

describe("a Route Handler finds out who is calling", () => {
  it("is allowed with withUser, getCurrentUser or assertUser", async () => {
    await allows(
      "app/api/things/route.ts",
      `import { withUser } from "@/lib/api"\nexport async function POST() {\n  return withUser(async () => Response.json({}))\n}\n`,
    )
    await allows(
      "app/api/things/route.ts",
      `import { getCurrentUser } from "@/lib/auth"\nexport const GET = async () => {\n  const user = await getCurrentUser()\n  return Response.json({ user })\n}\n`,
    )
  })

  it("is refused when it asks nobody", async () => {
    await refuses("app/api/things/route.ts", `export async function GET() {\n  return Response.json({})\n}\n`, /does not gate \/api/)
    await refuses("app/api/things/[id]/route.ts", `import { handler } from "@/lib/x"\nexport const DELETE = handler\n`, /defined here/)
    await refuses("app/api/things/route.ts", `import { GET } from "@/lib/x"\nexport { GET }\n`, /defined here/)
  })

  it("lets the two that are open on purpose be open", async () => {
    await allows("app/api/health/route.ts", `export function GET() {\n  return Response.json({ ok: true })\n}\n`)
    await allows("app/api/cron/publish/route.ts", `export function GET() {\n  return Response.json({ ok: true })\n}\n`)
  })
})

describe("what may be imported where", () => {
  it("keeps stand-ins under tests/", async () => {
    await refuses(
      "lib/publish/registry.ts",
      `import { sandboxRules } from "@/tests/sandbox-network"\nexport const all = [sandboxRules]\n`,
      /Stand-ins live under tests/,
    )
    await refuses(
      "lib/publish/worker.ts",
      `import { stubFetch } from "../../tests/http"\nexport const x = stubFetch\n`,
      /Stand-ins live under tests/,
    )
    await allows("lib/publish/anything.test.ts", `import { stubFetch } from "@/tests/http"\nexport const x = stubFetch\n`)
  })

  it("lets only the registries and a network's own folder name a network", async () => {
    await refuses(
      "components/publish/composer.tsx",
      `import { blueskyRules } from "@/lib/publish/networks/bluesky/rules"\nexport const x = blueskyRules\n`,
      /two registries/,
    )
    await refuses(
      "lib/publish/worker.ts",
      `import type { Thing } from "@/lib/publish/networks/youtube/adapter"\nexport type X = Thing\n`,
      /two registries/,
    )
    await allows(
      "lib/publish/registry.ts",
      `import { blueskyRules } from "@/lib/publish/networks/bluesky/rules"\nexport const x = blueskyRules\n`,
    )
    await allows(
      "lib/publish/networks/threads/adapter.ts",
      `import { graph } from "@/lib/publish/networks/meta/graph"\nexport const x = graph\n`,
    )
  })

  it("keeps what the browser imports free of server code", async () => {
    await refuses("lib/publish/networks/bluesky/rules.ts", `import "server-only"\nexport const x = 1\n`, /imported by the browser/)
    await refuses(
      "lib/publish/networks/bluesky/rules.ts",
      `import { createHash } from "node:crypto"\nexport const x = createHash\n`,
      /imported by the browser/,
    )
    await refuses(
      "lib/publish/registry.ts",
      `import { blueskyAdapter } from "@/lib/publish/networks/bluesky/adapter"\nexport const x = blueskyAdapter\n`,
      /imported by the browser/,
    )
    await refuses("lib/publish/types.ts", `import { db } from "@/lib/db"\nexport const x = db\n`, /imported by the browser/)
    await allows("lib/publish/types.ts", `import type { Db } from "@/lib/db"\nexport type X = Db\n`)
    await allows(
      "lib/publish/networks/bluesky/adapter.ts",
      `import "server-only"\nimport { createHash } from "node:crypto"\nexport const x = createHash\n`,
    )
  })

  it("hands an adapter only to the worker, the token store and the connect flow", async () => {
    await refuses(
      "app/studio/publish/page.tsx",
      `import { getAdapter } from "@/lib/publish/adapters"\nexport const x = getAdapter\n`,
      /signs in and posts/,
    )
    await allows(
      "app/studio/publish/page.tsx",
      `import { isNetworkAvailable } from "@/lib/publish/adapters"\nexport const x = isNetworkAvailable\n`,
    )
    await allows(
      "app/api/connect/[network]/start/route.ts",
      `import { getCurrentUser } from "@/lib/auth"\nimport { getAdapter } from "@/lib/publish/adapters"\nexport async function GET() {\n  return Response.json({ user: await getCurrentUser(), getAdapter })\n}\n`,
    )
  })

  it("opens sealed values in one place each", async () => {
    await refuses("lib/posts.ts", `import { open } from "@/lib/crypto"\nexport const x = open\n`, /opened in one place/)
    await refuses(
      "app/api/things/route.ts",
      `import { getCurrentUser } from "@/lib/auth"\nimport * as crypto from "@/lib/crypto"\nexport async function GET() {\n  return Response.json({ user: await getCurrentUser(), crypto })\n}\n`,
      /opened in one place/,
    )
    await allows("lib/posts.ts", `import { isCryptoConfigured } from "@/lib/crypto"\nexport const x = isCryptoConfigured\n`)
    await allows("lib/social-accounts.ts", `import { open, seal } from "@/lib/crypto"\nexport const x = [open, seal]\n`)
  })

  it("reaches the library only through lib/library/", async () => {
    await refuses(
      "lib/scripts.ts",
      `import { searchContent } from "@/lib/library/client"\nexport const x = searchContent\n`,
      /Only lib\/library\/ calls the library/,
    )
    await allows("lib/scripts.ts", `import { searchLibrary } from "@/lib/library/search"\nexport const x = searchLibrary\n`)
    await allows("lib/library/search.ts", `import { searchContent } from "@/lib/library/client"\nexport const x = searchContent\n`)
  })

  it("lets only the agent and its model know the AI SDK", async () => {
    const sdk = `import { streamText } from "ai"\nexport const x = streamText\n`
    await refuses("app/api/scripts/generate/route.ts", sdk, /know the AI SDK/)
    await refuses(
      "lib/scripts.ts",
      `import { createOpenRouter } from "@openrouter/ai-sdk-provider"\nexport const x = createOpenRouter\n`,
      /know the AI SDK/,
    )
    await allows("lib/script/agents/script.ts", sdk)
    await refuses("lib/script/agents/deeper/file.ts", sdk, /know the AI SDK/)
    await allows(
      "lib/script/model.ts",
      `import { createOpenRouter } from "@openrouter/ai-sdk-provider"\nexport const x = createOpenRouter\n`,
    )
    await allows("components/script/generate-form.tsx", `import { wordsFor } from "@/lib/script/rules"\nexport const x = wordsFor\n`)
  })

  it("keeps the script rules the browser imports free of server code", async () => {
    await refuses(
      "lib/script/rules.ts",
      `import { getScript } from "@/lib/scripts"\nexport const x = getScript\n`,
      /imported by the browser/,
    )
    await refuses(
      "lib/script/rules.ts",
      `import { explain } from "@/lib/script/agents/run"\nexport const x = explain\n`,
      /imported by the browser/,
    )
    await allows("lib/script/rules.ts", `import type { ScriptView } from "@/lib/scripts"\nexport type X = ScriptView\n`)
  })

  it("reads the session only through lib/auth.ts", async () => {
    await refuses(
      "app/studio/page.tsx",
      `import { getAuth } from "firebase-admin/auth"\nexport const x = getAuth\n`,
      /one place that says who is calling/,
    )
    await refuses(
      "lib/posts.ts",
      `import { readSession } from "@/lib/session"\nexport const x = readSession\n`,
      /one place that says who is calling/,
    )
    await allows("components/studio/account-menu.tsx", `import { LOGOUT_PATH } from "@/lib/sign-in"\nexport const x = LOGOUT_PATH\n`)
    await allows("lib/auth.ts", `import { readSession } from "@/lib/session"\nexport const x = readSession\n`)
    await allows("app/api/session/route.ts", `import { startSession } from "@/lib/session"\nexport const x = startSession\n`)
  })

  it("keeps Firebase's browser code on the sign-in page", async () => {
    await refuses(
      "components/publish/composer.tsx",
      `import { getAuth } from "firebase/auth"\nexport const x = getAuth\n`,
      /only on the sign-in page/,
    )
    await refuses(
      "app/studio/page.tsx",
      `import { getClientAuth } from "@/lib/firebase-client"\nexport const x = getClientAuth\n`,
      /only on the sign-in page/,
    )
    await allows("components/login/sign-in-card.tsx", `import { signInWithPopup } from "firebase/auth"\nexport const x = signInWithPopup\n`)
  })
})

describe("who sends posts and who writes them", () => {
  const send = `declare const adapter: { publish(job: unknown): Promise<unknown> }\nexport const x = () => adapter.publish({})\n`
  const write = `declare const db: { update(table: unknown): unknown }\ndeclare const postTargets: unknown\nexport const x = () => db.update(postTargets)\n`

  it("lets only the worker hand a post to an adapter", async () => {
    await refuses("app/studio/publish/actions.ts", send, /Only the worker/)
    await refuses("lib/posts.ts", send, /Only the worker/)
    await allows("lib/publish/worker.ts", send)
  })

  it("lets only lib/posts.ts and the worker write posts and targets", async () => {
    await refuses("lib/social-accounts.ts", write, /written only in/)
    await refuses("lib/publish/networks/bluesky/adapter.ts", write, /written only in/)
    await allows("lib/posts.ts", write)
    await allows("lib/publish/worker.ts", write)
  })

  it("lets only lib/scripts.ts write scripts", async () => {
    const change = `declare const db: { update(table: unknown): unknown }\ndeclare const scripts: unknown\nexport const x = () => db.update(scripts)\n`
    await refuses("app/studio/script/actions.ts", change, /written only in lib\/scripts\.ts/)
    await refuses("lib/posts.ts", change, /written only in lib\/scripts\.ts/)
    await refuses("lib/script/agents/script.ts", change, /written only in lib\/scripts\.ts/)
    await allows("lib/scripts.ts", change)
    await refuses("lib/scripts.ts", write, /written only in/)
  })

  it("lets only lib/cast.ts write a story's cast", async () => {
    const change = `declare const db: { update(table: unknown): unknown }\ndeclare const scriptCharacters: unknown\nexport const x = () => db.update(scriptCharacters)\n`
    await refuses("app/studio/script/actions.ts", change, /written only in lib\/cast\.ts/)
    await refuses("lib/scripts.ts", change, /written only in lib\/cast\.ts/)
    await refuses("lib/posts.ts", change, /written only in lib\/cast\.ts/)
    await allows("lib/cast.ts", change)
    const script = `declare const db: { update(table: unknown): unknown }\ndeclare const scripts: unknown\nexport const x = () => db.update(scripts)\n`
    await refuses("lib/cast.ts", script, /written only in lib\/scripts\.ts/)
  })

  it("lets only lib/frames.ts write a storyboard's frames", async () => {
    const change = `declare const db: { insert(table: unknown): unknown }\ndeclare const scriptFrames: unknown\nexport const x = () => db.insert(scriptFrames)\n`
    await refuses("app/api/scripts/[scriptId]/frames/route.ts", change, /written only in lib\/frames\.ts/)
    await refuses("lib/scripts.ts", change, /written only in lib\/frames\.ts/)
    await refuses("lib/cast.ts", change, /written only in lib\/frames\.ts/)
    await allows("lib/frames.ts", change)
    const cast = `declare const db: { update(table: unknown): unknown }\ndeclare const scriptCharacters: unknown\nexport const x = () => db.update(scriptCharacters)\n`
    await refuses("lib/frames.ts", cast, /written only in lib\/cast\.ts/)
  })

  it("lets only lib/voice.ts write a voice-over's clips", async () => {
    const change = `declare const db: { insert(table: unknown): unknown }\ndeclare const scriptAudio: unknown\nexport const x = () => db.insert(scriptAudio)\n`
    await refuses("app/api/scripts/[scriptId]/voice/route.ts", change, /written only in lib\/voice\.ts/)
    await refuses("lib/scripts.ts", change, /written only in lib\/voice\.ts/)
    await refuses("lib/frames.ts", change, /written only in lib\/voice\.ts/)
    await allows("lib/voice.ts", change)
    const frame = `declare const db: { update(table: unknown): unknown }\ndeclare const scriptFrames: unknown\nexport const x = () => db.update(scriptFrames)\n`
    await refuses("lib/voice.ts", frame, /written only in lib\/frames\.ts/)
  })

  it("lets only lib/storybooks.ts write storybooks", async () => {
    const change = `declare const db: { update(table: unknown): unknown }\ndeclare const storybooks: unknown\nexport const x = () => db.update(storybooks)\n`
    await refuses("app/studio/script/storybooks/actions.ts", change, /written only in lib\/storybooks\.ts/)
    await refuses("lib/scripts.ts", change, /written only in lib\/storybooks\.ts/)
    await refuses("lib/media.ts", change, /written only in lib\/storybooks\.ts/)
    await allows("lib/storybooks.ts", change)
    const frame = `declare const db: { update(table: unknown): unknown }\ndeclare const scriptFrames: unknown\nexport const x = () => db.update(scriptFrames)\n`
    await refuses("lib/storybooks.ts", frame, /written only in lib\/frames\.ts/)
  })

  it("lets only lib/clipper/sources.ts write a Clipper source or its transcript, and only lib/clipper/clips.ts a clip", async () => {
    const source = `declare const db: { update(table: unknown): unknown }\ndeclare const clipperSources: unknown\nexport const x = () => db.update(clipperSources)\n`
    const transcript = `declare const db: { insert(table: unknown): unknown }\ndeclare const clipperTranscripts: unknown\nexport const x = () => db.insert(clipperTranscripts)\n`
    const clip = `declare const db: { delete(table: unknown): unknown }\ndeclare const clipperClips: unknown\nexport const x = () => db.delete(clipperClips)\n`
    await refuses("app/studio/clipper/actions.ts", source, /written only in lib\/clipper\/sources\.ts/)
    await refuses("lib/clipper/worker.ts", source, /written only in lib\/clipper\/sources\.ts/)
    await refuses("lib/media.ts", transcript, /written only in lib\/clipper\/sources\.ts/)
    await refuses("lib/clipper/clips.ts", source, /written only in lib\/clipper\/sources\.ts/)
    await allows("lib/clipper/sources.ts", source)
    await allows("lib/clipper/sources.ts", transcript)
    await refuses("lib/clipper/sources.ts", clip, /written only in lib\/clipper\/clips\.ts/)
    await refuses("app/api/clipper/sources/route.ts", clip, /written only in lib\/clipper\/clips\.ts/)
    await allows("lib/clipper/clips.ts", clip)
  })

  it("keeps the Clipper's rules free of server code, and the AI SDK out of its worker", async () => {
    await refuses("lib/clipper/rules.ts", `import { db } from "@/lib/db"\nexport const x = db\n`, /imported by the browser/)
    await refuses(
      "lib/clipper/rules.ts",
      `import { getSource } from "@/lib/clipper/sources"\nexport const x = getSource\n`,
      /imported by the browser/,
    )
    await refuses("lib/clipper/worker.ts", `import { APICallError } from "ai"\nexport const x = APICallError\n`, /know the AI SDK/)
    await allows("lib/script/agents/clips.ts", `import { generateText } from "ai"\nexport const x = generateText\n`)
  })
})
