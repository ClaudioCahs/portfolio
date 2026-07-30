import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';
import { buildDir } from '@/lib/paths';
import { loadOwnedProject } from '@/lib/api';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string; path?: string[] }> };

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
};

/**
 * Serves a project's built site so the editor can show it in an iframe.
 *
 * The preview is owner-only and never cached — the student edits a section and
 * expects to see it change, and a stale frame reads as a bug in their site.
 */
export async function GET(_request: Request, { params }: Params) {
  const { id, path } = await params;

  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;

  const root = buildDir(id);
  const requested = (path ?? []).join('/');

  // Normalise, then confirm the result is still inside the project's build
  // directory — the path segments arrive from the URL and cannot be trusted.
  const resolved = normalize(join(root, requested));
  if (!resolved.startsWith(root)) {
    return new Response('Not found', { status: 404 });
  }

  const candidates =
    requested === '' || requested.endsWith('/')
      ? [join(resolved, 'index.html')]
      : [resolved, join(resolved, 'index.html'), `${resolved}.html`];

  for (const candidate of candidates) {
    try {
      const info = await stat(candidate);
      if (!info.isFile()) continue;

      const body = await readFile(candidate);
      return new Response(new Uint8Array(body), {
        headers: {
          'Content-Type': CONTENT_TYPES[extname(candidate).toLowerCase()] ?? 'application/octet-stream',
          'Cache-Control': 'no-store',
        },
      });
    } catch {
      // Try the next candidate.
    }
  }

  return new Response('Not found', { status: 404 });
}
