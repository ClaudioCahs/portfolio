import { z } from 'zod';
import { Page, SiteConfig } from './site.js';
import { Theme } from './theme.js';

/**
 * Stage 5 — the feedback loop.
 *
 * Everything up to here is one-directional: the site gets built and the student
 * either accepts it or hand-edits sections. That's fine for a typo and useless
 * for "this feels too formal" — the kind of note a person actually has once they
 * see their site.
 *
 * So: they say what they want in their own words, and the model revises the
 * portfolio. The output is a *partial* update — only what it changed — which is
 * merged and then validated as a whole. Returning everything each time would be
 * slower and would let an untouched page get quietly rewritten.
 */

export const RevisionResult = z.object({
  /** One or two sentences addressed to the student, in plain language. */
  summary: z.string().min(1),
  /** What actually changed, one short line each. Shown as a list. */
  changes: z.array(z.string()).default([]),
  /** Present only when the request was about words or structure. */
  pages: z.array(Page).optional(),
  /** Present only when the request was about how it looks. */
  theme: Theme.optional(),
  /** Present only when the request was about name, links, contact details. */
  site: SiteConfig.optional(),
  /**
   * Set when the request can't be honoured — asking for a fact we don't have,
   * or something the template can't do. The student gets told, not ignored.
   */
  declined: z.string().default(''),
});
export type RevisionResult = z.infer<typeof RevisionResult>;

/** One exchange in the feedback conversation, persisted so it can be re-read. */
export const FeedbackTurn = z.object({
  id: z.string(),
  /** What the student asked for, verbatim. */
  request: z.string(),
  summary: z.string().default(''),
  changes: z.array(z.string()).default([]),
  declined: z.string().default(''),
  /** Portfolio revision number this produced, for rollback. */
  revision: z.number().int().nonnegative().nullable().default(null),
  createdAt: z.string(),
});
export type FeedbackTurn = z.infer<typeof FeedbackTurn>;
