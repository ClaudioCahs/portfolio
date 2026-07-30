import { buildSite } from '@portfolio/builder';
import { reviewPortfolio } from '@portfolio/ai';
import { updateProject } from '@/lib/store';
import { assetsDir, buildDir } from '@/lib/paths';
import { describeError, fail, loadOwnedProject, ok } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 180;

type Params = { params: Promise<{ id: string }> };

/**
 * Builds the site and reviews it in the same request.
 *
 * They belong together: the review reports on what was actually built, including
 * whether the build succeeded at all. Builds take a couple of seconds, which is
 * fast enough to stay in the request — moving them to a queue is a scaling
 * decision, not a correctness one.
 */
export async function POST(_request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;
  const project = result.project;

  if (!project.portfolio) return fail('There is nothing to build yet.', 409);

  try {
    const build = await buildSite({
      portfolio: project.portfolio,
      assetsDir: assetsDir(id),
      outDir: buildDir(id),
      // The preview is served from a sub-path, so every internal link and asset
      // URL has to be built for that prefix. Export rebuilds at the root.
      basePath: `/preview/${id}`,
    });

    const review = await reviewPortfolio({
      portfolio: project.portfolio,
      build: { ok: build.ok, log: build.log },
    });

    updateProject(id, {
      status: build.ok ? 'ready' : 'building',
      buildLog: build.ok ? null : build.log,
      review,
      lastBuiltAt: build.ok ? new Date().toISOString() : project.lastBuiltAt,
      error: build.ok ? null : (build.error ?? 'The build failed.'),
    });

    return ok({
      ok: build.ok,
      durationMs: build.durationMs,
      previewUrl: `/preview/${id}/`,
      review,
      ...(build.ok ? {} : { log: build.log.slice(-4000) }),
    });
  } catch (error) {
    const message = describeError(error);
    updateProject(id, { error: message });
    return fail(message, 500);
  }
}
