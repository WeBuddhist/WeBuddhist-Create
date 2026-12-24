import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

import studio from "./eslint/studio.mjs"

/* Files that are tests or belong to them. The design rules below are about
   the app; a test may reach wherever it needs to. */
const TESTS = ["**/*.test.ts", "**/*.test.tsx", "tests/**"]
const TEST_FILES = ["\\.test\\.tsx?$", "^tests/"]

/* Only runDueWork sends a post to a network, and only lib/posts.ts and the
   worker change a post or its targets (each change of a target's status is
   written to post_target_events there). */
const SENDS = {
  selector: "CallExpression[callee.type='MemberExpression'][callee.property.name=/^(publish|checkStatus)$/]",
  message: "Only the worker (runDueWork in lib/publish/worker.ts) hands a post to a network's adapter.",
}
const WRITES = {
  selector: "CallExpression[callee.property.name=/^(insert|update|delete)$/][arguments.0.name=/^(posts|postTargets|postTargetEvents)$/]",
  message:
    "Posts and their targets are written only in lib/posts.ts and lib/publish/worker.ts, which keep a post's status in step with its targets and log every change.",
}

/* Only lib/scripts.ts changes a script: who may change it, and the one
   move its status makes, are decided there. */
const SCRIPT_WRITES = {
  selector: "CallExpression[callee.property.name=/^(insert|update|delete)$/][arguments.0.name='scripts']",
  message: "Scripts are written only in lib/scripts.ts, which keeps each to its owner and closes a run once.",
}

/* Only lib/cast.ts changes a story's cast: a sheet's status makes one
   move at a time, and a member leaves with its sheets. */
const CAST_WRITES = {
  selector: "CallExpression[callee.property.name=/^(insert|update|delete)$/][arguments.0.name='scriptCharacters']",
  message: "A story's cast is written only in lib/cast.ts, which keeps each sheet's status to one move at a time.",
}

/* Only lib/frames.ts changes a storyboard: a frame's status makes one
   move at a time, and a frame leaves with its picture. */
const FRAME_WRITES = {
  selector: "CallExpression[callee.property.name=/^(insert|update|delete)$/][arguments.0.name='scriptFrames']",
  message: "A storyboard's frames are written only in lib/frames.ts, which keeps each frame's status to one move at a time.",
}

/* Only lib/voice.ts changes a voice-over: a clip's status makes one move
   at a time, and a clip leaves with its sound. */
const AUDIO_WRITES = {
  selector: "CallExpression[callee.property.name=/^(insert|update|delete)$/][arguments.0.name='scriptAudio']",
  message: "A voice-over's clips are written only in lib/voice.ts, which keeps each clip's status to one move at a time.",
}

/* Only lib/storybooks.ts changes a storybook: it checks the revision a
   save began from, and keeps the pictures a book names. */
const STORYBOOK_WRITES = {
  selector: "CallExpression[callee.property.name=/^(insert|update|delete)$/][arguments.0.name='storybooks']",
  message: "Storybooks are written only in lib/storybooks.ts, which refuses a save that would undo a newer one.",
}

/* Only lib/clipper/sources.ts changes a Clipper source or its transcript:
   each move of a source names the status it moves from, and the day's
   allowance is counted from its rows. */
const SOURCE_WRITES = {
  selector: "CallExpression[callee.property.name=/^(insert|update|delete)$/][arguments.0.name=/^(clipperSources|clipperTranscripts)$/]",
  message: "A Clipper source and its transcript are written only in lib/clipper/sources.ts, which moves a source one step at a time.",
}

/* Only lib/clipper/clips.ts changes a clip: every edge lands on a
   sentence of the transcript, and a clip leaves with the video made of it. */
const CLIP_WRITES = {
  selector: "CallExpression[callee.property.name=/^(insert|update|delete)$/][arguments.0.name='clipperClips']",
  message: "Clips are written only in lib/clipper/clips.ts, which keeps every edge on a sentence of the transcript.",
}

/* Only lib/credits.ts writes what a creator spent, was given or asked
   for: a spend and the balance it comes out of change together, and a
   spend is returned once. */
const CREDIT_WRITES = {
  selector: "CallExpression[callee.property.name=/^(insert|update|delete)$/][arguments.0.name=/^(creditEvents|creditRequests)$/]",
  message: "Credits are written only in lib/credits.ts, which keeps every spend in step with the balance and returns it once.",
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Installed agent skills and their sample files: not app code.
    ".agents/**",
    ".claude/**",
  ]),

  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: { studio },
    rules: {
      "studio/server-action-asserts-user": "error",
      "studio/import-boundaries": [
        "error",
        [
          {
            from: "^@/tests(/|$)|^(\\.\\.?/)+tests/",
            onlyIn: TEST_FILES,
            message: "Stand-ins live under tests/ and stay there: the app knows only real networks, accounts and data.",
          },
          {
            from: "^@/lib/publish/networks/",
            onlyIn: ["^lib/publish/networks/", "^lib/publish/(registry|adapters)\\.ts$", ...TEST_FILES],
            message:
              "Only a network's own folder and the two registries (lib/publish/registry.ts, lib/publish/adapters.ts) name a network. Everything else is driven by its rules.",
          },
          {
            from: "^server-only$|^node:|^pg$|^drizzle-orm|^ai(/|$)|^@ai-sdk/|^@/lib/(db|storage|crypto|media|posts|social-accounts|auth|api|library|scripts|cast|frames|voice|storybooks)(/|$)|^@/lib/clipper/(clips|sources|worker)$|^@/lib/credits$|^@/lib/script/(agents/[^/]+|model|citations)$|^@/lib/publish/(adapters|worker|ticker|oauth)$|/adapter$",
            notIn: [
              "^lib/publish/networks/[^/]+/rules\\.ts$",
              "^lib/publish/(registry|types)\\.ts$",
              "^lib/media-rules\\.ts$",
              "^lib/script/rules\\.ts$",
              "^lib/storybook/rules\\.ts$",
              "^lib/clipper/rules\\.ts$",
              "^lib/credits/(rules|changed)\\.ts$",
            ],
            types: true,
            message:
              "This file is imported by the browser as well as the server: nothing server-only in it. Put that in the network's adapter.ts, or for scripts in lib/scripts.ts or lib/script/agents/.",
          },
          {
            from: "^ai(/|$)|^@ai-sdk/|^@openrouter/ai-sdk-provider$",
            onlyIn: ["^lib/script/agents/[^/]+\\.ts$", "^lib/script/model\\.ts$", ...TEST_FILES],
            message:
              "Only the agents (lib/script/agents/) and lib/script/model.ts know the AI SDK: its API changes with every major version, and those files are what a change should cost.",
          },
          {
            from: "^@/lib/publish/adapters$",
            names: ["getAdapter"],
            onlyIn: [
              "^lib/publish/worker\\.ts$",
              "^lib/social-accounts\\.ts$",
              "^lib/publish/session-connect\\.ts$",
              "^app/\\[locale\\]/studio/publish/accounts/actions\\.ts$",
              "^app/api/connect/",
              ...TEST_FILES,
            ],
            message:
              "An adapter signs in and posts. Only the worker, the token store (lib/social-accounts.ts) and the connect flow (app/api/connect, the accounts actions, lib/publish/session-connect.ts) hold one.",
          },
          {
            from: "^@/lib/library/client$",
            onlyIn: ["^lib/library/", ...TEST_FILES],
            message:
              "Passages come through searchLibrary (lib/library/search.ts), which asks the library the way its search needs asking. Only lib/library/ calls the library itself.",
          },
          {
            from: "^@/lib/crypto$",
            names: ["open", "seal"],
            onlyIn: ["^lib/social-accounts\\.ts$", "^lib/publish/oauth\\.ts$", "^lib/publish/session-connect\\.ts$", ...TEST_FILES],
            message:
              "Sealed values are opened in one place each: an account's tokens in lib/social-accounts.ts (getFreshAccessToken), a sign-in round trip's state in lib/publish/oauth.ts, the sign-in a network gave for the studio's own in lib/publish/session-connect.ts.",
          },
          {
            from: "^firebase-admin",
            onlyIn: ["^lib/session\\.ts$"],
            message: "lib/auth.ts is the one place that says who is calling: use getCurrentUser, assertUser or requireUser.",
          },
          {
            from: "^@/lib/session$",
            names: ["readSession", "startSession"],
            onlyIn: ["^lib/auth\\.ts$", "^proxy\\.ts$", "^app/api/session/", ...TEST_FILES],
            message: "lib/auth.ts is the one place that says who is calling: use getCurrentUser, assertUser or requireUser.",
          },
          {
            from: "^firebase(/|$)|^@/lib/firebase-client$",
            onlyIn: ["^lib/firebase-client\\.ts$", "^components/login/", "^components/publish/session-connect\\.tsx$"],
            message:
              "Firebase runs in the browser only on the sign-in page, and where a network takes that sign-in as its own (components/publish/session-connect.tsx). After that the session is the server's cookie (lib/session.ts).",
          },
        ],
      ],
      "no-restricted-syntax": [
        "error",
        SENDS,
        WRITES,
        SCRIPT_WRITES,
        CAST_WRITES,
        FRAME_WRITES,
        AUDIO_WRITES,
        STORYBOOK_WRITES,
        SOURCE_WRITES,
        CLIP_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  {
    files: ["lib/posts.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        SENDS,
        SCRIPT_WRITES,
        CAST_WRITES,
        FRAME_WRITES,
        AUDIO_WRITES,
        STORYBOOK_WRITES,
        SOURCE_WRITES,
        CLIP_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  {
    files: ["lib/scripts.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        SENDS,
        WRITES,
        CAST_WRITES,
        FRAME_WRITES,
        AUDIO_WRITES,
        STORYBOOK_WRITES,
        SOURCE_WRITES,
        CLIP_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  {
    files: ["lib/frames.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        SENDS,
        WRITES,
        SCRIPT_WRITES,
        CAST_WRITES,
        AUDIO_WRITES,
        STORYBOOK_WRITES,
        SOURCE_WRITES,
        CLIP_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  {
    files: ["lib/voice.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        SENDS,
        WRITES,
        SCRIPT_WRITES,
        CAST_WRITES,
        FRAME_WRITES,
        STORYBOOK_WRITES,
        SOURCE_WRITES,
        CLIP_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  {
    files: ["lib/cast.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        SENDS,
        WRITES,
        SCRIPT_WRITES,
        FRAME_WRITES,
        AUDIO_WRITES,
        STORYBOOK_WRITES,
        SOURCE_WRITES,
        CLIP_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  {
    files: ["lib/storybooks.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        SENDS,
        WRITES,
        SCRIPT_WRITES,
        CAST_WRITES,
        FRAME_WRITES,
        AUDIO_WRITES,
        SOURCE_WRITES,
        CLIP_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  {
    files: ["lib/clipper/sources.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        SENDS,
        WRITES,
        SCRIPT_WRITES,
        CAST_WRITES,
        FRAME_WRITES,
        AUDIO_WRITES,
        STORYBOOK_WRITES,
        CLIP_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  {
    files: ["lib/clipper/clips.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        SENDS,
        WRITES,
        SCRIPT_WRITES,
        CAST_WRITES,
        FRAME_WRITES,
        AUDIO_WRITES,
        STORYBOOK_WRITES,
        SOURCE_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  {
    files: ["lib/credits.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        SENDS,
        WRITES,
        SCRIPT_WRITES,
        CAST_WRITES,
        FRAME_WRITES,
        AUDIO_WRITES,
        STORYBOOK_WRITES,
        SOURCE_WRITES,
        CLIP_WRITES,
      ],
    },
  },
  // An adapter's own steps may be called publish or checkStatus.
  {
    files: ["lib/publish/networks/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        WRITES,
        SCRIPT_WRITES,
        CAST_WRITES,
        FRAME_WRITES,
        AUDIO_WRITES,
        STORYBOOK_WRITES,
        SOURCE_WRITES,
        CLIP_WRITES,
        CREDIT_WRITES,
      ],
    },
  },
  { files: ["lib/publish/worker.ts", ...TESTS], rules: { "no-restricted-syntax": "off" } },

  // The proxy does not gate /api, so each Route Handler asks who is calling.
  { files: ["app/**/route.ts"], rules: { "studio/route-identifies-caller": "error" } },
  {
    // Open on purpose. Adding a file here is a decision to review.
    files: [
      "app/api/health/route.ts", // the host's health check: reads nothing
      "app/api/cron/publish/route.ts", // a monitor, let in by CRON_SECRET
      "app/api/session/route.ts", // signing in: it is what makes a caller known
      "app/api/session/end/route.ts", // signing out: drops the cookie, reads nothing
    ],
    rules: { "studio/route-identifies-caller": "off" },
  },
])

export default eslintConfig
