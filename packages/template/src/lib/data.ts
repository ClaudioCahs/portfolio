import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parsePortfolio, type Portfolio } from '@portfolio/schema';

/**
 * The template's single input.
 *
 * `PORTFOLIO_DATA` points at one JSON file describing an entire site. Nothing
 * about any particular person lives in this repo — set the env var and the same
 * template builds anyone's portfolio. With the var unset it falls back to the
 * Claudio fixture, which keeps `npm run dev` useful and gives us a golden test
 * case whose output we already trust.
 */

const here = dirname(fileURLToPath(import.meta.url));
const FALLBACK = resolve(here, '../../../../fixtures/claudio/portfolio.json');

let cached: Portfolio | null = null;

export function loadPortfolio(): Portfolio {
  if (cached) return cached;

  const path = process.env.PORTFOLIO_DATA
    ? resolve(process.env.PORTFOLIO_DATA)
    : FALLBACK;

  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (cause) {
    throw new Error(
      `Could not read portfolio data at ${path}. ` +
        `Set PORTFOLIO_DATA to a portfolio.json file.`,
      { cause },
    );
  }

  // Validated here rather than at render time: a bad field should fail the
  // build with a field path, not render as a silently blank section.
  cached = parsePortfolio(JSON.parse(raw));
  return cached;
}
