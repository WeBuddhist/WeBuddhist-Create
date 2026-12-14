# Script tool: what was measured and why it is built this way

Research done on 14 December 2026, before the Script tool was built. It
covers two questions: how the WeBuddhist library's search behaves, and which
library should run the agent that writes a script. Read it before changing
`lib/library/` or swapping the agent's framework.

Everything about the library was measured against the live API with read-only
requests. Everything about the frameworks comes from their own documentation
and the npm registry; the link is beside each claim.

## The library API

The library is the OpenPecha API v2 (version 2.16.1 when measured), at
`https://library-prod.webuddhist.com`. Its reference is at `/docs` and the
machine-readable description at `/openapi.json`. Every request carries the
key in an `X-API-Key` header; without it the answer is 401.

The studio uses five routes, all of them GET:

| Route | What it gives |
| --- | --- |
| `/v2/content-search?query=&search_type=similar&limit=` | Places where the words occur |
| `/v2/segments/{id}/content` | A segment's words, as one JSON string |
| `/v2/segments/{id}` | Its `reference` (such as "1-86"), its `type`, and where its lines start and end |
| `/v2/texts/{id}` | The text's `title` (by language) and `language` |
| `/v2/editions/{id}` | The edition's `source`, often a link (84000's page for the translation) |

The same API has routes that create, change and delete texts, editions and
segments, under the same key header. Whether the studio's key may use them
was not tested. `lib/library/client.ts` can only send GET.

### What a search hit is

```json
{
  "text_id": "7N1oRaQngpfGYFU96SgI0",
  "edition_id": "kd134uCUMB6CZ1xhFhOv9",
  "segment_ids": ["LaDm2ytMx7VsRbO6qj0ke", "jEhgBQvpbNmJoOOSKPAij", "2qEAOIPumNMji198S7qeP"],
  "context_span": { "start": 19786, "end": 19986 },
  "match_span": null,
  "score": 5.268808,
  "context": "materials coming together,Fire cannot be.“Likewise, from unpleasant words…"
}
```

`context` is about 200 characters around the match. `segment_ids` are the one
to three segments those characters run across. Of 100 hits for "happiness",
60 named one segment, 34 named two and 6 named three.

### How the search matches

| Query | Hits (limit 10) | What it shows |
| --- | --- | --- |
| `anger` | 10, from 8 texts | A single word works |
| `how to deal with anger` | 0 | Every word must be present |
| `deal anger` | 0 | Dropping the small words does not help if one word is absent |
| `cause of happiness` | 10 | Small words count like any other |
| `the` | 10 | There is no list of ignored words |
| `angre` | 0 | No tolerance for spelling |
| `patien*` | 0 | No wildcards |
| `happy` / `happiness` | 9 texts / 2 texts, different ones | No word forms |
| `Happiness` | same as `happiness` | Case is ignored |
| `anger hatred` | 10 | Both words, anywhere in the passage |
| `anger OR hatred` | 1 | `OR` is read as a word |
| `anger \| hatred` | same as `anger hatred` | Punctuation is dropped |
| `loving-kindness` / `loving kindness` | identical | A hyphen is a space |
| `བདེ་བ` | 10, Tibetan texts | It searches every language at once |

`search_type=exact` matches the words as a phrase ("cause of happiness": 2
hits, against 10 for `similar`). The studio uses `similar`.

Other limits:

- `limit` is at most 100; more is refused with 422.
- There is no language filter. A text's language comes from `/v2/texts/{id}`.
- Hits cluster. The first 100 for "happiness" came from 23 texts, 32 of them from one.
- A score ranks the hits of one search. Scores of different searches cannot be compared: "loving kindness" tops out near 11.7, "happiness" near 4.3.
- Repetitive texts score high. The Abhidhamma books ("The Book of Pairs", "The Book of Conditional Relations") lead many searches because they repeat the word, and they make poor quotations.

### Segments

A segment is a verse or a paragraph. Of 24 measured, the shortest was 90
characters, the middle one 402 and the longest 3,641.

A segment's content arrives with nothing between one line and the next:
"…through the meetingOf the grinding stick…". `/v2/segments/{id}` gives each
line's start and end, counted in characters from the start of the edition,
and they fit the content exactly (24 of 24). `splitLines` in
`lib/library/search.ts` uses them to put the line breaks back.

### Speed

| Request | Time |
| --- | --- |
| One search | 0.4 to 10.5 s, usually under 2 s |
| Segment content, segment, edition | 0.25 to 0.4 s |
| Text | about 0.6 s |
| `searchLibrary` with 4 to 6 queries, start to finish | 2 to 4.5 s |

### What `lib/library/search.ts` does about it

The agent sends up to six queries of a word or two. For each call the search:

1. runs every query at once, 30 hits each;
2. deals the hits out in turn (each query's best, then each query's second), since scores do not compare;
3. keeps hits from English texts, three per text at most, no segment twice, twelve in all;
4. reads each passage whole, restores its lines, and cuts one longer than 1,800 characters to the lines around the match;
5. reports how many hits each query had, so the agent can see that a query found nothing and try other words.

A text's title and language are remembered for the life of the process.

Checked against the live library: "how to deal with anger" as one query
returns nothing; `anger`, `hatred`, `patience`, `ill will` return 12 passages
from 11 texts in 2.1 s.

## The agent's framework

The agent is one loop with one tool, a handful of rounds, text streamed to
the browser, and the provider left open (the decision of 14 December 2026).

| | Vercel AI SDK | LangChain + LangGraph | A provider's own SDK |
| --- | --- | --- | --- |
| Version | `ai` 7.1.5 | `langchain` 1.6.11, `@langchain/langgraph` 1.8.0 | `@anthropic-ai/sdk` 1.20.0, `@openai/agents` 0.23.2, `@google/genai` 3.9.0 |
| The loop | `ToolLoopAgent`, or `streamText` with `stopWhen` | `createAgent({ model, tools })` | Anthropic's tool runner (beta), OpenAI's `run()`, a manual loop for Google |
| Changing provider | One line | One line | A rewrite |
| Streaming from a route handler | Documented, with typed tool states | Documented for LangGraph's own server; none for a plain route | Raw events; the format is ours to write |
| Typed final result | `Output.object` | `responseFormat` | Differs by provider |
| zod 4 | Yes | Yes | Yes |
| Stability | Three major versions in eleven months | 1.x is long-term support | Anthropic's runner is beta; OpenAI's is 0.x |

Sources:

- AI SDK: [agents](https://github.com/vercel/ai/blob/main/content/docs/03-agents/02-building-agents.mdx), [loop control](https://ai-sdk.dev/docs/agents/loop-control), [tools](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling), [structured data](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data), [streaming custom data](https://ai-sdk.dev/docs/ai-sdk-ui/streaming-data), [migration to 7.0](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0), [npm](https://www.npmjs.com/package/ai).
- LangChain and LangGraph: [agents](https://docs.langchain.com/oss/javascript/langchain/agents), [streaming](https://docs.langchain.com/oss/javascript/langchain/streaming), [structured output](https://docs.langchain.com/oss/javascript/langchain/structured-output), [LangGraph overview](https://docs.langchain.com/oss/javascript/langgraph/overview), [release policy](https://docs.langchain.com/oss/javascript/release-policy), [migration to v1](https://docs.langchain.com/oss/javascript/migrate/langchain-v1).
- Provider SDKs: [Anthropic tool runner](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-runner), [OpenAI Agents streaming](https://openai.github.io/openai-agents-js/guides/streaming/), [Google GenAI](https://github.com/googleapis/js-genai).
- Next.js 16's own guide to streaming from a route handler uses the AI SDK (`node_modules/next/dist/docs/app/api-reference/file-conventions/route.md`, "Streaming").

### The choice: the AI SDK

- It is the only one of the three that keeps the provider open and also documents how to stream from a Next.js route.
- LangGraph calls itself "a low-level orchestration framework and runtime for long-running, stateful agents". It installs a graph runtime, a checkpointer and a LangSmith client. A single loop that finishes in a minute uses none of them.
- A provider's SDK is the lightest path once the provider is fixed, and it is not.

What the choice costs, and how that is contained:

- The AI SDK renames things between majors (version 7 renamed `stepCountIs`, `onStepFinish`, `fullStream` and `system`). The version is pinned exactly, and only `lib/script/agent.ts` and `lib/script/model.ts` import it.
- It needs Node 22 or later and is ESM-only.
- Its quickstart defaults to Vercel's AI Gateway. The studio passes a provider package's model instead, so nothing goes through the gateway.

### When to move to LangGraph

1. A run must survive a restart or a deploy and carry on.
2. A creator approves or edits something in the middle of a run, such as the passages before the draft.
3. The work becomes separate stages with shared state: research, outline, draft, check.

### Not verified

- No page states that the AI SDK supports Next.js 16 or React 19. The evidence is the peer range of `@ai-sdk/react`, which the studio does not use.
- Render's default Node version.
- That a streamed response of a minute or more is not cut off on Render.
