import {
  ReviewReport,
  validateThemeContrast,
  describeContrastIssues,
  safeParsePortfolio,
  type Portfolio,
  type ReviewFinding,
  type ReviewReport as ReviewReportType,
} from '@portfolio/schema';
import { callWithSchema, MODELS } from './client.js';

/**
 * Stage 4 — the reviewer.
 *
 * Referenced by the original site-builder agent ("invoke before the
 * site-reviewer") and by Claudio's own projects page, but never actually
 * written. This is it.
 *
 * Three layers, cheapest first: schema validation, then mechanical checks that
 * don't need a model at all, then a model pass for the judgement calls. It
 * reports; it never edits. The student decides what to act on.
 */

export interface ReviewInput {
  portfolio: Portfolio | unknown;
  /** Result of the real build. Skipped checks are honestly reported as skipped. */
  build?: { ok: boolean; log: string };
}

const DRAFT_MARKER = '[DRAFT]';
const PLACEHOLDER_PATTERNS = [
  /\[unknown\]/i,
  /\[content pending\]/i,
  /\blorem ipsum\b/i,
  /\bTODO\b/,
  /\bTBD\b/,
  /\bexample\.com\b/i,
];

/** Deterministic checks. No tokens, no latency, no chance of a hallucinated finding. */
function mechanicalFindings(portfolio: Portfolio): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  // Collected rather than pushed per slot: a page with three drafted sections
  // is one thing for the student to do, not three identical warnings.
  const draftPages = new Set<string>();

  const contrastIssues = validateThemeContrast(portfolio.theme);
  if (contrastIssues.length > 0) {
    findings.push({
      severity: 'blocker',
      category: 'accessibility',
      message: 'Some colours on your site are too low-contrast to read comfortably.',
      location: {},
      suggestion: describeContrastIssues(contrastIssues),
    });
  }

  portfolio.pages.forEach((page) => {
    page.slots.forEach((slot, slotIndex) => {
      const blob = JSON.stringify(slot);

      if (blob.includes(DRAFT_MARKER)) draftPages.add(page.title);

      for (const pattern of PLACEHOLDER_PATTERNS) {
        if (pattern.test(blob)) {
          findings.push({
            severity: 'blocker',
            category: 'placeholder_content',
            message: `Your ${page.title} page still contains placeholder text.`,
            location: { page: page.slug, slotIndex },
            suggestion: `Search for "${pattern.source.replace(/\\b|\\/g, '')}" and replace it.`,
          });
          break;
        }
      }

      if (slot.type === 'photo_gallery') {
        const missing = slot.content.items.filter((item) => item.alt.trim() === '').length;
        if (missing > 0) {
          findings.push({
            severity: 'suggestion',
            category: 'accessibility',
            message: `${missing} of your photos have no description, so screen readers skip them.`,
            location: { page: page.slug, slotIndex },
            suggestion: 'Add a short description of what each photo shows.',
          });
        }
      }
    });
  });

  for (const title of draftPages) {
    findings.push({
      severity: 'suggestion',
      category: 'placeholder_content',
      message: `There's still text on your ${title} page that we drafted for you.`,
      location: {},
      suggestion: 'Read it over and make it sound like you.',
    });
  }

  if (!portfolio.site.seo.description) {
    findings.push({
      severity: 'suggestion',
      category: 'seo',
      message: 'Your site has no description, so search results and link previews will look bare.',
      location: {},
      suggestion: 'Add one sentence describing who you are and what you do.',
    });
  }

  if (portfolio.site.emails.length === 0 && portfolio.site.links.length === 0) {
    findings.push({
      severity: 'suggestion',
      category: 'missing_content',
      message: "There's no way for anyone to contact you from this site.",
      location: {},
      suggestion: 'Add an email address or a link to a profile.',
    });
  }

  return findings;
}

const SYSTEM = `You are reviewing a student's finished portfolio site before they publish it.

You are looking for things that would embarrass them or lose them an opportunity:
copy that reads as unfinished or generic, sections that promise something they
never deliver, a bio that says nothing concrete, inconsistent tone between pages,
a page with almost nothing on it.

Rules:
- Write every finding directly to the student, in plain language. No jargon.
  Not "slot 3 has insufficient content" — "your Projects page only has one project
  on it, which makes the section look unfinished".
- Give a concrete next step for each one. "Add two sentences about what you
  actually built" beats "expand this section".
- Do not invent problems to seem thorough. A good site with two small suggestions
  is a perfectly good result, and saying so is more useful than padding.
- Never suggest they add something factual you don't know is true.
- severity: "blocker" for things that would genuinely embarrass them,
  "suggestion" for real improvements, "nitpick" for polish.
- Do not report missing alt text, low contrast, or placeholder markers — those are
  already checked mechanically and will be reported without you.

Finish with a two-sentence summary they'd actually want to read. If the site is in
good shape, say so plainly.

Call submit_review.`;

export async function reviewPortfolio(input: ReviewInput): Promise<ReviewReportType> {
  const parsed = safeParsePortfolio(input.portfolio);

  if (!parsed.ok) {
    return {
      version: 1,
      passedSchema: false,
      passedBuild: false,
      findings: parsed.errors.map((error) => ({
        severity: 'blocker' as const,
        category: 'build' as const,
        message: 'Something in your site data is malformed, so it cannot be built.',
        location: {},
        suggestion: error,
      })),
      summary: "We couldn't build your site — the data has a problem we need to fix first.",
    };
  }

  const portfolio = parsed.data;
  const mechanical = mechanicalFindings(portfolio);
  const buildOk = input.build?.ok ?? false;

  const buildFindings: ReviewFinding[] =
    input.build && !input.build.ok
      ? [
          {
            severity: 'blocker' as const,
            category: 'build' as const,
            message: "Your site didn't build successfully.",
            location: {},
            suggestion: input.build.log.slice(-2000),
          },
        ]
      : [];

  let modelFindings: ReviewFinding[] = [];
  let summary = '';

  try {
    const report = await callWithSchema({
      model: MODELS.reviewer,
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content:
            `Here is the finished site as structured data.\n\n` +
            `${JSON.stringify(portfolio, null, 2)}\n\n` +
            `Review it.`,
        },
      ],
      toolName: 'submit_review',
      toolDescription: 'Submit your review of the site.',
      schema: ReviewReport,
      maxTokens: 8000,
    });
    modelFindings = report.findings;
    summary = report.summary;
  } catch {
    // A failed review must not block publishing — the mechanical checks already
    // ran, and those are the ones that actually gate quality.
    summary = 'We checked your site automatically. The detailed review is unavailable right now.';
  }

  const findings = [...buildFindings, ...mechanical, ...modelFindings];
  const rank = { blocker: 0, suggestion: 1, nitpick: 2 } as const;
  findings.sort((a, b) => rank[a.severity] - rank[b.severity]);

  return {
    version: 1,
    passedSchema: true,
    passedBuild: buildOk,
    findings,
    summary: summary || describeOutcome(findings),
  };
}

function describeOutcome(findings: ReviewFinding[]): string {
  const blockers = findings.filter((f) => f.severity === 'blocker').length;
  if (blockers > 0) {
    return `There ${blockers === 1 ? 'is 1 thing' : `are ${blockers} things`} worth fixing before you publish.`;
  }
  if (findings.length === 0) return 'Your site looks good. Nothing is holding it back.';
  return `Your site is in good shape — ${findings.length} optional improvement${findings.length === 1 ? '' : 's'} below.`;
}

export { mechanicalFindings };
