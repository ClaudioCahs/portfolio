import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildSite, zipDirectory } from '@portfolio/builder';
import { assetsDir, exportPath } from '@/lib/paths';
import { DATA_ROOT } from '@/lib/paths';
import { fail, loadOwnedProject } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

/**
 * Download the finished site as a ZIP.
 *
 * This is a first-class way to finish, not a fallback. A student with no GitHub
 * account — which is most of the audience — should still walk away owning their
 * site rather than renting it from us.
 */
export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;

  if (!result.project.portfolio) {
    return fail('Build your site before downloading it.', 409);
  }

  // Rebuilt at the domain root rather than zipping the preview build: the
  // preview is compiled for /preview/<id>/, and those URLs would be broken
  // everywhere else. What the student downloads has to work when they open it.
  const rootBuild = join(DATA_ROOT, 'projects', id, 'export');
  const build = await buildSite({
    portfolio: result.project.portfolio,
    assetsDir: assetsDir(id),
    outDir: rootBuild,
    basePath: '/',
  });

  if (!build.ok) {
    return fail("We couldn't package your site. Try rebuilding it first.", 500);
  }

  const zipPath = exportPath(id);
  await zipDirectory(rootBuild, zipPath);
  const bytes = await readFile(zipPath);

  const safeTitle =
    result.project.title.replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '-') || 'portfolio';

  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${safeTitle}.zip"`,
      'Content-Length': String(bytes.length),
    },
  });
}
