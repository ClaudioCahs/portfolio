import { defineConfig } from 'astro/config';
import { resolve } from 'node:path';

/**
 * The template is built once per user, so the three things that vary per build
 * are environment variables rather than committed config:
 *
 *   PORTFOLIO_DATA        path to the portfolio.json to render
 *   PORTFOLIO_PUBLIC_DIR  static assets for this user (CV, photos, favicon)
 *   PORTFOLIO_OUT_DIR     where to write the built site
 *
 * With none of them set you get the Claudio fixture out of ./public — which is
 * what `npm run dev` should do.
 */
const publicDir = process.env.PORTFOLIO_PUBLIC_DIR
  ? resolve(process.env.PORTFOLIO_PUBLIC_DIR)
  : undefined;

const outDir = process.env.PORTFOLIO_OUT_DIR
  ? resolve(process.env.PORTFOLIO_OUT_DIR)
  : undefined;

export default defineConfig({
  output: 'static',
  site: process.env.PORTFOLIO_SITE_URL || undefined,
  // Portfolios are not always served from the root of a domain: the editor
  // preview lives under /preview/<project-id>/ and a GitHub Pages project site
  // lives under /<repo-name>/. Astro rewrites its own asset URLs from this;
  // src/lib/url.ts handles links that appear in content.
  base: process.env.PORTFOLIO_BASE_PATH || '/',
  ...(publicDir ? { publicDir } : {}),
  ...(outDir ? { outDir } : {}),
  // Default directory format (/about/index.html) — works unmodified on GitHub
  // Pages, Netlify, and plain object storage with an index document.
  devToolbar: { enabled: false },
  vite: {
    // Builds run concurrently in the worker; keep them from fighting over stdout.
    logLevel: 'warn',
  },
});
