import {
  RevisionResult,
  describeContrastIssues,
  parsePortfolio,
  validateThemeContrast,
  type FeedbackTurn,
  type Portfolio,
  type RevisionResult as RevisionResultType,
} from '@portfolio/schema';
import { callWithSchema, MODELS } from './client.js';

/**
 * Stage 5 — revising a finished site from the student's own words.
 *
 * The model gets the whole portfolio and one instruction, and returns only the
 * parts it changed. Merging and validating happens here, so a revision can
 * never produce a site that doesn't build — the same trust model as every other
 * stage, applied to editing rather than creation.
 */

const SYSTEM = `You are revising a personal website that is already finished, based on what
its owner just told you they want changed. They are a student, not a programmer.

WHAT YOU GET
The complete site as JSON, and one request in their words.

WHAT YOU RETURN
Only the parts you actually changed:
- "pages" if the request is about wording, sections, or the order of things
- "theme" if it's about how it looks — colours, fonts, spacing, corners
- "site" if it's about their name, email, links, or the CV download
Return a whole array or object for whatever you touch, not a fragment. Leave the
other fields out entirely — omitting "theme" means the design stays exactly as it is.

HOW TO INTERPRET THEM
- Take the smallest change that satisfies the request. "Make the intro shorter"
  means shorten the intro, not rewrite the page.
- Vague requests are still real requests. "It feels a bit cold" is about tone and
  colour; make a judgement, make the change, and say what you did.
- If they ask for something on one page, don't quietly change the others.
- Keep their voice. You are editing their site, not replacing it with yours.

WHAT YOU MUST NOT DO
- Never invent a fact about them. If they ask you to "add my internship at Siemens"
  and you have no details, add what they told you and nothing more.
- Never delete content they didn't ask you to remove.
- Never write CSS or HTML. Design changes are theme values only.
- Do not touch the schema shape: same section types, same required fields.

IF YOU CAN'T DO IT
Put a plain-language explanation in "declined" and change nothing. Reasons that
qualify: you'd have to make up a fact, or the site simply can't do that. "I don't
know where you did your internship — tell me and I'll add it" is a good answer.
Guessing is not.

ALWAYS
Write "summary" as one or two sentences to them, in the first person, plainly:
"I've shortened the intro and made the tone more casual." List each concrete
change in "changes" — short lines, no jargon, no section numbers.`;

export interface ReviseRequest {
  portfolio: Portfolio;
  /** What the student typed. */
  feedback: string;
  /** Earlier turns, so "actually make it even shorter" makes sense. */
  history?: FeedbackTurn[];
}

export interface ReviseOutcome {
  portfolio: Portfolio;
  result: RevisionResultType;
  /** False when the model declined or changed nothing. */
  changed: boolean;
}

export async function reviseSite(request: ReviseRequest): Promise<ReviseOutcome> {
  const history = (request.history ?? [])
    .slice(-6)
    .map((turn) => `They asked: "${turn.request}"\nYou did: ${turn.summary || turn.declined}`)
    .join('\n\n');

  const prompt =
    `Here is the site as it stands:\n\n\`\`\`json\n` +
    `${JSON.stringify(request.portfolio, null, 2)}\n\`\`\`\n\n` +
    (history ? `## Earlier in this conversation\n\n${history}\n\n` : '') +
    `## What they want changed\n\n"${request.feedback}"\n\n` +
    `Make that change and return only what you touched.`;

  const result = await callWithSchema({
    model: MODELS.reviser,
    system: SYSTEM,
    messages: [],
    prompt,
    toolName: 'submit_revision',
    toolDescription: 'Submit the revised parts of the site and a summary of what changed.',
    schema: RevisionResult,
    maxTokens: 16000,
    timeoutMs: 600_000,
    // The same contrast gate as the themer. A revision is not a way around it.
    extraValidate: (value) => {
      if (!value.theme) return [];
      const issues = validateThemeContrast(value.theme);
      return issues.length === 0 ? [] : describeContrastIssues(issues).split('\n');
    },
  });

  if (result.declined) {
    return { portfolio: request.portfolio, result, changed: false };
  }

  const merged = {
    ...request.portfolio,
    ...(result.site ? { site: result.site } : {}),
    ...(result.theme ? { theme: result.theme } : {}),
    ...(result.pages ? { pages: result.pages } : {}),
  };

  // Validated as a whole, not per-part: a change that's individually valid can
  // still produce a portfolio that isn't.
  const portfolio = parsePortfolio(merged);

  return {
    portfolio,
    result,
    changed: Boolean(result.site || result.theme || result.pages),
  };
}
