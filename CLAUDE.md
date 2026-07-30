# Working in this repo

This is the **feedback loop** iteration, running on the Claude Code transport.
Siblings: `../portfolio` (Anthropic API) and `../portfolio-agentsdk` (transport
only, no feedback loop). Read [README.md](README.md) first; this file is the
things that are easy to get wrong.

## The rule everything else follows from

`packages/schema` is the authority. Model output is a *proposal*; the schema
decides. When you add a field, add it there first and let the compiler show you
what needs updating.

Never widen a schema to make a model's output validate. `callWithSchema` already
feeds validation errors back and retries, so a rejection is working as designed.

## The reviser (`packages/ai/src/reviser.ts`)

Returns a **partial** portfolio — only `pages`, `theme` or `site`, whichever it
touched — which is merged and then validated as a whole. Three properties the
route depends on, none of which should be removed:

- **A revision that doesn't build gets rolled back** and the previous site is
  rebuilt. The student must never be left looking at a broken preview.
- **Contrast is re-validated** on any returned theme. Revision is not a way
  around the guardrail.
- **`declined` is a first-class outcome.** Asking for a fact we don't have should
  produce "tell me and I'll add it", never an invention. If you find yourself
  making `declined` easier to ignore, stop.

Every turn is persisted in `feedback_turns` so the conversation survives a reload
and gives the model continuity for "actually, even shorter".

## The transport split

Everything goes through `callWithSchema` in `packages/ai/src/client.ts`. When you
add a stage, write it against `callWithSchema` and it works on both transports.
Three things differ:

- **File input.** The agent transport spawns a subprocess and cannot receive
  bytes — it reads from disk with `Read`. Anything taking a file must accept
  `filePath` *and* `data`.
- **Model ids.** Claude Code's `--model` takes tier aliases (`opus`, `sonnet`,
  `haiku`). `modelTier()` maps them.
- **Multi-turn.** No cross-request tool loop; the interviewer replays the
  transcript in the prompt each turn.

## Things learned the hard way in `packages/agent-transport`

- The submit tool's argument must be typed as an **object**
  (`z.record(z.string(), z.unknown())`). With `z.unknown()` the model sends a
  *stringified* JSON blob. Verified with `probe.mjs`.
- Keep the tool schema minimal; the real schema goes in the prompt as text. The
  MCP layer does not handle `$defs`/`$ref`.
- `settingSources: []`, or the agent inherits the developer's `~/.claude` config.
- Strip a placeholder `ANTHROPIC_API_KEY` — the subprocess prefers it over OAuth.
- Send only the schema for the turn you're on. `Spec` is ~29,000 characters.

## zod 3 and zod 4 coexist on purpose

The Agent SDK requires zod 4; the rest of the repo is on zod 3.
`packages/agent-transport` is the only package with zod 4 and its public boundary
is `unknown` — it never imports a project schema. Don't "simplify" that.

## Middleware must not cover /api

`apps/web/src/middleware.ts` matches pages only. Middleware makes Next buffer
request bodies and truncate them at 10MB; a truncated multipart upload then fails
to parse, which is what made five-photo uploads fail with "upload malformed". API
routes only ever *read* the session cookie, so they don't need middleware.

## Draft markers

`stripDraftMarkers` runs in the builder, so no component needs to know about the
marker and every slot type is covered. Do not reintroduce per-component
stripping — that's what let a `[DRAFT] ` render literally in a timeline bullet.
The marker stays in the stored data because the editor uses it to flag "we wrote
this — check it". Covered by a test in `packages/builder/src/build.test.ts`.

## Adding a slot type

Four edits, no more:

1. Schema + union entry in `packages/schema/src/slots.ts`
2. A label in `SLOT_LABELS` (plain language — "slot" never reaches a user)
3. A component in `packages/template/src/components/`
4. One dispatch line in `SlotRenderer.astro`

Then teach the interviewer it exists, in the "BUILDING THE PAGES" list in
`packages/ai/src/interviewer.ts`.

## Links, assets and anchors in the template

Every internal `href` and `src` must go through `withBase()` from
`src/lib/url.ts` — sites are served from `/preview/<id>/` and from `/<repo>/` on
GitHub Pages, not just a domain root.

Slots carry an optional `anchor`, rendered as an `id` by `SlotRenderer`. The
interviewer builds single-page sites with `#experience`-style buttons.

## The template must stay person-agnostic

`npm test --workspace @portfolio/builder` builds both fixtures and asserts
Claudio's content doesn't leak into Amara's site.

## Cookies and sessions

Sessions are established in middleware and only ever *read* elsewhere. Next
throws if you write a cookie during a Server Component render. `token.ts` uses
Web Crypto so the same code runs in middleware and route handlers.

## Builds

`buildSite` serialises through one queue because Astro caches inside the template
directory. `@portfolio/builder`, `@portfolio/ai`, `@portfolio/agent-transport`
and the Agent SDK are all in `serverExternalPackages` — they resolve paths and
spawn subprocesses, and bundling breaks both.

## Writing for students

Every user-facing string is read by someone who is not a programmer. No "slot",
"schema", "component", "build", "deploy". Errors say what to do next. The
feedback panel in particular should sound like a person, not a form.
