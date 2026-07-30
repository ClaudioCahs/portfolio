/**
 * Prefixes internal links with the site's base path.
 *
 * A portfolio is not always served from the root of a domain: the editor preview
 * lives under /preview/<project-id>/, and a GitHub Pages project site lives under
 * /<repo-name>/. Astro rewrites its own asset URLs for `base` automatically, but
 * it cannot know that a string in the content is a link — so every internal href
 * and src in a component goes through here.
 *
 * External URLs, anchors and mailto: links pass through untouched.
 */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

export function withBase(path: string): string {
  if (!path.startsWith('/')) return path;
  return `${BASE}${path}`;
}

/** Rewrites the hrefs inside already-rendered inline markdown. */
export function withBaseInHtml(html: string): string {
  if (BASE === '') return html;
  return html.replace(/(href|src)="\/(?!\/)/g, `$1="${BASE}/`);
}
