# Portfolio Builder — Plan

Turning the Claude Code subagent prototype into a web app that non-technical
students can use end to end.

## Decisions locked

| Decision | Choice |
|---|---|
| Build model | **Hybrid** — deterministic slot rendering + AI-generated *validated theme tokens* |
| Scope | **Real product** — auth, database, versioning, come-back-and-edit |
| Publishing | **Push to student's GitHub** (primary), **ZIP download** (first-class, not a fallback), **custom domain**, plus **first-party hosting** — see below |
| Stack | **Next.js + Claude API** (Messages API, tool use, schema-validated output) |

## Guiding principle

The prototype's real output was never a website — it was a **validated slot
array**. Every page in `site/` is the same 14 lines: load a YAML file, map over
it, dispatch each entry on `slot.type`. The web app doesn't reinvent that; it
replaces the *chat* as the interface that produces the array.

So the keystone of the whole system is a shared schema package. Everything —
the AI layer, the template, the editor UI, the builder — imports the same
types. The AI is never trusted; its output is validated at the boundary and
repaired on failure.

---

## Target architecture

```
portfolio/
├── apps/
│   └── web/              Next.js (App Router): UI + API routes + auth
├── packages/
│   ├── schema/           zod: Brief, Spec, Slot union, Theme, SiteConfig
│   ├── ai/               Claude API: extractor, interviewer, themer, reviewer
│   ├── template/         the Astro site, de-personalized + themeable
│   └── builder/          {slots, theme, assets} → astro build → dist/
├── services/
│   └── worker/           build + publish jobs (queue-backed)
└── fixtures/
    └── claudio/          today's site content — golden end-to-end test case
```

`site/` becomes `packages/template/`. Claudio's existing content moves to
`fixtures/claudio/` and becomes the regression test: a known-good input whose
output we already trust.

### The schema package is the contract

Today [`site/src/content/config.ts`](site/src/content/config.ts) declares
`content: z.record(z.unknown())` — a malformed slot renders blank instead of
erroring. Once AI output drives the site, that schema *is* the safety net, and
right now it catches nothing.

Replace it with a discriminated union keyed on `type`, one schema per slot:
`hero`, `prose`, `timeline`, `card_grid`, `skill_groups`, `award_list`,
`language_list`, `photo_gallery`, `game_embed`, `now_list`, `contact`.

### Theme: constrained, not free-form

The interviewer already collects vibe / reference sites / palette / typography.
Today the builder turns that into hand-written CSS — nondeterministic and
unreviewable. Instead the AI emits a small token object:

```ts
Theme = {
  palette: { bg, surface, border, text, textMuted, accent, accent2 }
  fonts:   { sans, display?, mono? }   // from a curated self-hosted allowlist
  density: 'compact' | 'comfortable' | 'airy'
  radius:  'sharp' | 'soft' | 'round'
  heroVisual: 'abstract_shape' | 'monogram' | 'photo' | 'none'
}
```

Rendered into the `:root` block that
[`site/src/styles/global.css`](site/src/styles/global.css) already has. Two
hard guardrails:

- **Fonts from an allowlist only**, self-hosted. (Today BaseLayout loads Google
  Fonts from a CDN — a GDPR problem for EU students.)
- **Contrast validated to WCAG AA.** If the AI picks an unreadable pair, reject
  and retry with the failure as feedback. Non-negotiable: a student cannot be
  shipped an illegible site.

---

## The AI layer

Three of the four stages already exist as prompts in `.claude/agents/`. They
port over as system prompts nearly verbatim — with `Claudio` replaced by
template variables and `AskUserQuestion` replaced by a tool.

### Extractor
One Messages API call, PDF attached as a document block (Claude reads PDFs
natively — no parsing library), forced tool call `submit_brief(Brief)`. Keeps
the citation rule. Sonnet-class.

### Interviewer
A tool loop, not a single call:

```
tools:
  ask_questions({ phase, questions: [{ id, text, help, kind, required, options? }] })
  submit_spec(Spec)
```

Model calls `ask_questions` → server persists the turn and returns it → client
renders it as a card-based form → answers post back as a `tool_result` → loop
continues. Terminates on `submit_spec`. Same four phases, same
never-ask-one-at-a-time rule. **Every turn is persisted**, so a student can
close the tab and resume. Opus-class — this is where personality matters.

### Themer
Brief + interview answers + reference URLs → `Theme`. Validate, repair, retry.
Cheap.

### Reviser — the feedback loop (fifth stage)
Added after the first real runs made the gap obvious: the pipeline was
one-directional, so a student who looked at their finished site and thought
"this is too formal" had no way to say so. Hand-editing sections covers a typo;
it does not cover a reaction.

They describe the change in their own words; the model returns only the parts it
touched (`pages`, `theme` or `site`), which are merged and validated as a whole.
Three properties make it safe to hand a student:

- It declines rather than inventing. "Add my internship at Siemens" with no
  details produces "tell me and I'll add it".
- A revision that fails to build is rolled back and the previous site rebuilt.
- Contrast is re-validated, so "warmer colours" can't yield an unreadable site.

The conversation is persisted, so follow-ups like "even shorter" have context.

### Reviewer — the missing fourth stage
Referenced in [`site-builder.md:3`](.claude/agents/site-builder.md) and in
Claudio's own projects page, but never written. Three layers:

1. Schema validation (mechanical)
2. Build check — does `astro build` succeed
3. AI pass — spec↔site coverage, leftover `[DRAFT]` / `[unknown]` content, tone
   consistency, accessibility

Surfaces findings to the student as plain-language suggestions. It never
silently rewrites their content.

---

## Data model

Postgres. Versioning mirrors the existing `brief_vN` / `spec_vN` file
convention, which gives history and undo for free.

- `User` — github id, email
- `Project` — user, name, status
- `Asset` — kind (cv | photo | doc), storage key, mime, metadata
- `Brief` — project, version, json, status
- `Spec` — project, version, json, status (draft | confirmed)
- `InterviewTurn` — phase, questions, answers  *(resumability)*
- `Theme` — project, tokens
- `Build` — spec version, status, log, artifact key
- `Publication` — target (github | zip), repo url, domain, status

---

## Publishing

### GitHub push
GitHub **App** (finer-grained than an OAuth app) → create a repo in the
student's account → commit a **self-contained project**: the Astro template,
their content JSON, their assets, and a GitHub Action that builds and deploys
to Pages.

Pushing built output only would be simpler, but pushing the source means the
student genuinely owns something they can keep editing. The app force-updates a
managed branch on republish.

### ZIP download
Zip the built `dist/` plus the source. Trivial once the builder exists.

**This must be a first-class path, not a fallback** — a mechanical-engineering
student may well not have a GitHub account, and that's exactly the audience.

### Custom domain
Because sites live on the student's GitHub Pages rather than our
infrastructure, this reduces to: a `CNAME` file in their repo, a DNS setup
wizard, and a verification check. Cheaper than usual — but the domain binds to
*their* Pages deployment, not to us.

### First-party hosting
Added after the initial decision, once it was clear the editor needs a live
preview regardless: builds are served back through an owner-gated route and
iframed in the editor. That is the same machinery as hosting finished sites, so
offering `name.ourdomain.com` later costs almost nothing extra.

**Built and working today** as the preview at `/preview/<project-id>/`. Sites are
compiled for that sub-path via Astro's `base` plus a `withBase()` helper for
links that live in content — the same mechanism GitHub Pages project sites need,
since those are served from `/<repo-name>/`.

---

## Auth

**Sign in with GitHub** is the natural primary: it's one identity, one consent
flow, and the publish step needs the token anyway.

But it cannot be the only option — students without GitHub accounts are a core
part of the audience. Email magic link as a full-strength second path, with
ZIP + custom-domain-elsewhere as their publishing route.

---

## Non-technical friendliness

The differentiator, and worth treating as a hard requirement:

- **Never show JSON or YAML to the user.** Not once.
- **Editable extraction review.** After the CV is parsed, show the facts in
  plain-language fields the student can correct. Makes the AI fallible-but-
  fixable instead of wrong-and-stuck.
- **Every question** gets one sentence, concrete options, an example, and a
  no-penalty "not sure / skip".
- **Live preview** updating as they answer — they watch the site assemble.
- **Click-to-edit on the preview itself**, not a sidebar form.
- **Photos**: drag-drop, auto-resize, **AI-suggested alt text and captions**.
  (Today's `photos.yaml` has one-word alts and empty captions — an easy,
  visible win.)
- No "slot", "schema", "build", or "deploy" in any user-facing copy.

---

## Status

Phases 0–2 are built and tested. What follows records what exists, and what is
next.

### Phase 0 — De-personalise the template ✅

Everything that used to be a Claudio literal is now data.

- `packages/schema` — the contract. A discriminated `Slot` union replaces
  `z.record(z.unknown())`, plus `Theme`, `SiteConfig`, `Brief`, `Spec`,
  `ReviewReport`, and WCAG contrast validation.
- `packages/template` — the Astro site, driven by one `portfolio.json`. Six
  hand-written page files collapsed into one `[...slug].astro`; nav, footer,
  hero monogram and CV button all read from `SiteConfig`. Five themes ship, all
  contrast-checked by the test suite. Dark mode added. Fonts self-hosted via
  `@fontsource` — the Google Fonts CDN link is gone.
- `packages/builder` — `{data, assets} → dist`, plus ZIP.
- `fixtures/claudio` and `fixtures/minimal` — two complete people.

**Exit criterion met.** The builder test suite builds both fixtures and asserts
Claudio's content does not appear in Amara's site. A grep for personal data in
`packages/template/src` returns only comments.

### Phase 1 — Pipeline as a service ✅

`packages/ai`, four stages behind one `callWithSchema` helper that validates
every model response against its zod schema and retries with the validation
errors as feedback.

- **Extractor** — PDF in as a document block, `Brief` out.
- **Interviewer** — the `ask_questions` / `submit_spec` tool loop. The whole
  conversation is persisted per turn, so the interview is resumable.
- **Themer** — `DesignIntent` → `Theme`, with contrast failures fed back as a
  retry. This is the entire AI-theming surface: no model-authored CSS ever
  reaches a page.
- **Reviewer** — the fourth stage the prototype referenced but never had.
  Schema check, build check, deterministic checks (placeholder text, draft
  markers, missing alt text, contrast, missing contact details), then a model
  pass for judgement. It reports; it never edits.

### Phase 2 — The web app ✅

`apps/web`. Upload → editable extraction review → card-based interview → theme
gallery → live preview → section editor → download.

- SQLite through a repository layer that validates every JSON column on read, so
  switching to Postgres is a connection change rather than a rewrite.
- Every brief, spec and portfolio is versioned in a `revisions` table — the
  `brief_v1` / `spec_v2` convention from the prototype, as rows.
- Sessions are anonymous and signed, established in middleware, with the seam
  for GitHub OAuth and email magic-link sign-in above them.
- Preview is owner-gated and path-traversal-checked.

Verified by a 17-check end-to-end script covering session handling, upload
validation, schema rejection, build, preview, asset resolution, traversal
defence, ZIP export, and cross-user isolation.

### Phase 2.5 — Feedback loop and polish ✅

Driven by the first real end-to-end runs and by using the thing:

- **Reviser stage** (above), with a conversational panel under the preview.
- **The CV review screen is fully editable** — every section has an Edit button
  that turns the summary into a form, with add and remove throughout. The
  read-only view stays the default because most of what we extract is right, and
  a screen of input boxes makes it look like homework.
- **`[DRAFT]` markers are stripped at build time.** Only 3 of 11 slot types
  stripped them in their own component, so a marker rendered literally in the
  other 8. Now handled once in the builder; the marker stays in stored data
  because the editor uses it to flag drafted copy.
- **Multi-photo upload fixed.** Middleware made Next buffer and truncate request
  bodies at 10MB, and the truncated multipart failed to parse — five phone photos
  failed while one at a time worked. API routes are excluded from middleware; the
  browser also downscales images and uploads them one at a time with progress.
- **In-page anchors.** The interviewer writes single-page sites with
  `#experience` buttons; slots now carry an `anchor` rendered as an `id`.

### Phase 3 — Publishing (next)

GitHub App, repo creation, the Pages action, and the custom-domain wizard. The
ZIP path already works, and the base-path mechanism Pages needs is already built
and exercised by the preview.

### Phase 4 — Product polish

Real accounts, regenerate-only-affected-sections, OG images, a full
accessibility audit, i18n, analytics.

---

## Known gaps

Recorded rather than hidden:

- **Sign-in is anonymous.** A cleared cookie loses access to a project. The
  seam is there (`apps/web/src/lib/session.ts`); the OAuth flow is not.
- **GitHub publishing is stubbed** — the button is visibly disabled rather than
  pretending to work.
- **The API transport is still untested against the live API** — no key was
  available. The agent transport is verified end to end; the API path shares all
  the code above `callWithSchema` but its own last hop has never run.
- **Builds are serialised** behind a single queue because Astro caches inside
  the template directory. Fine at current scale; the fix at scale is a pool of
  template copies, not removing the lock.
- **Uploaded files are not garbage-collected** when a project is deleted. The
  database row cascades; the files on disk do not.
- **Unused font files ship in each build** — every family's `@font-face` is
  declared so browsers fetch only what's used, but Vite still copies all six
  families' `woff2` into `dist`. Pruning to the chosen family is a builder-side
  optimisation.

---

## Cross-cutting

**Privacy.** CVs are PII and the users are EU students. Retention policy,
delete-my-data, explicit disclosure that documents are processed by Anthropic,
and self-hosted fonts. Product requirements, not paperwork.

**Cost.** Roughly: extraction one call, interview 10–20 turns of growing
context, theming small, review one pass. Order of magnitude a few cents to
~$0.50 per portfolio. Sonnet for extraction and review, Opus for the interview
— the same model split the original agents chose, which was already right.

**Model IDs.** The agent files pin `claude-opus-4-7` / `claude-sonnet-4-6`,
a generation behind. Update on port.
