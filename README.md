# Portfolio Builder — feedback loop

A web app that turns a student's CV plus a short conversation into a personal
website they own — no coding, nothing to install.

Runs on your **Claude Code subscription**, no API key. This is the third
iteration of the project; the two before it are `../portfolio` (Anthropic API)
and `../portfolio-agentsdk` (subscription, no feedback loop).

## Getting started

```bash
npm install
npm run build:packages
npm run smoke:agent          # confirms your Claude Code login works — do this first
npm run dev                  # http://localhost:3000
```

## The five stages

```
CV (PDF)
  │
  ├─ extractor ──▶ Brief          faithful reading, fully editable by the student
  ├─ interviewer ─▶ Spec          four batched phases; produces pages and copy
  ├─ themer ─────▶ Theme          validated design tokens, never CSS
  │
  ▼
Portfolio  =  Spec + Theme        one JSON document; the only build input
  │
  ├─ builder ────▶ static site    Astro, ~1.5s
  ├─ reviewer ───▶ Review         what to fix before publishing
  └─ reviser ────▶ Portfolio′     ← new: "make the intro shorter" → rebuilt site
```

A page is an ordered list of typed *slots*, and `Portfolio` is the complete,
schema-validated description of a site. The AI proposes;
[`packages/schema`](packages/schema) decides.

## What's new in this iteration

**A feedback loop after the site is finished.** The student looks at their real
site and says what they'd change — in their own words, in a chat panel under the
preview. The model revises, the site rebuilds, and the conversation is kept so
"actually, even shorter" makes sense.

It returns only what it touched (`pages`, `theme` or `site`), which is merged and
then validated as a whole. Three safeguards worth knowing:

- **It won't invent facts.** Ask it to add an internship it knows nothing about
  and it declines and asks you for the detail, rather than making one up.
- **A revision that doesn't build is rolled back**, so you can never end up
  looking at a broken preview.
- **Contrast is re-checked**, so "use warmer colours" can't produce an
  unreadable site.

**Everything on the CV review screen is editable.** Every section has an Edit
button that turns the summary into a form — experience, education, skills,
languages, projects, awards, intro — with add and remove throughout.

**`[DRAFT]` markers never reach the finished site.** They're stripped centrally
at build time. Previously only three of eleven section types stripped them
themselves, so a marker could render literally in a timeline bullet.

**Multiple photos upload correctly.** Middleware was making Next buffer and
truncate request bodies at 10MB, and the truncated multipart then failed to
parse — which is why five phone photos failed and one at a time worked. API
routes are now excluded from middleware, and the browser downscales images
before upload and sends them one at a time with progress.

## Layout

| Path | What it is |
|---|---|
| [`packages/schema`](packages/schema) | The contract. Slot union, Theme, Brief, Spec, Review, Revision, contrast validation. |
| [`packages/agent-transport`](packages/agent-transport) | Structured queries through the Claude Agent SDK. |
| [`packages/template`](packages/template) | The Astro site. Renders any `portfolio.json`. |
| [`packages/builder`](packages/builder) | `{data, assets} → static site`, plus ZIP. |
| [`packages/ai`](packages/ai) | The five stages, transport-agnostic. |
| [`apps/web`](apps/web) | Upload → review → interview → theme → preview → feedback → publish. |

## Two guardrails that are not negotiable

**Contrast.** Every palette is checked to WCAG AA before it can be used —
including one produced by a feedback revision. A failure goes back to the model
with the exact ratios.

**Fonts are self-hosted.** No CDN request, so a visitor's IP never reaches a
third party — which matters when the audience is EU students and the input is a CV.

## Commands

```bash
npm run dev              # the web app
npm run smoke:agent      # is the Claude Code login working?
npm run e2e              # full pipeline against the sample CV
npm test                 # all package tests
npm run build:packages
```

Uploaded CVs are personal data. `.data/` is gitignored and should be treated as
such; see the privacy section of [PLAN.md](PLAN.md).
