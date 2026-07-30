export * from './slots.js';
export * from './theme.js';
export * from './site.js';
export * from './brief.js';
export * from './interview.js';
export * from './presets.js';
export * from './review.js';
export * from './revision.js';

import { Portfolio } from './site.js';
import type { Portfolio as PortfolioType } from './site.js';

/**
 * Parse untrusted portfolio JSON — AI output, an editor PATCH, a file on disk.
 * Throws with a readable path-prefixed message; nothing downstream has to guess
 * which field was wrong.
 */
export function parsePortfolio(input: unknown): PortfolioType {
  const result = Portfolio.safeParse(input);
  if (!result.success) {
    const lines = result.error.issues.map(
      (i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new Error(`Invalid portfolio data:\n${lines.join('\n')}`);
  }
  return result.data;
}

/** Non-throwing variant for the editor, which shows errors inline. */
export function safeParsePortfolio(
  input: unknown,
): { ok: true; data: PortfolioType } | { ok: false; errors: string[] } {
  const result = Portfolio.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  return {
    ok: false,
    errors: result.error.issues.map(
      (i) => `${i.path.join('.') || '(root)'}: ${i.message}`,
    ),
  };
}
