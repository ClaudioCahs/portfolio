export * from './client.js';
export * from './extractor.js';
export * from './interviewer.js';
export * from './themer.js';
export * from './reviewer.js';
export * from './reviser.js';
export * from './photos.js';

import type { Portfolio, Spec, Theme } from '@portfolio/schema';

/**
 * Spec (what goes on the site) + Theme (how it looks) = Portfolio (the build input).
 *
 * Kept as a plain function rather than another model call: there is nothing to
 * decide here, and a deterministic join is one less thing that can fail.
 */
export function composePortfolio(spec: Spec, theme: Theme): Portfolio {
  return {
    version: 1,
    site: {
      ...spec.site,
      language: spec.tone.language || spec.site.language,
    },
    theme: {
      ...theme,
      // The interview asked about the hero directly, so it wins over the
      // themer's guess.
      heroVisual: spec.designIntent.heroPreference,
    },
    pages: spec.pages,
  };
}
