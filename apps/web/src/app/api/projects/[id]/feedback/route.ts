import { reviseSite } from '@portfolio/ai';
import { reviewPortfolio } from '@portfolio/ai';
import { buildSite } from '@portfolio/builder';
import { z } from 'zod';
import {
  addFeedbackTurn,
  listFeedbackTurns,
  saveRevision,
  updateProject,
} from '@/lib/store';
import { assetsDir, buildDir } from '@/lib/paths';
import { describeError, fail, loadOwnedProject, ok } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 600;

type Params = { params: Promise<{ id: string }> };

const Body = z.object({
  feedback: z.string().trim().min(1).max(2000),
});

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;
  return ok({ turns: listFeedbackTurns(id) });
}

/**
 * "Change this" for a finished site.
 *
 * Revise → validate → rebuild → re-review, in one request. Doing the rebuild
 * here rather than making the student press another button is the point: they
 * asked for a change, so the next thing they should see is the change.
 */
export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;
  const project = result.project;

  if (!project.portfolio) return fail('There is no site to change yet.', 409);

  const body = Body.safeParse(await request.json().catch(() => ({})));
  if (!body.success) return fail('Tell us what you would like changed.');

  try {
    const revision = await reviseSite({
      portfolio: project.portfolio,
      feedback: body.data.feedback,
      history: listFeedbackTurns(id),
    });

    // Declined, or nothing actually changed — record it and say so honestly
    // rather than rebuilding an identical site and implying we did something.
    if (!revision.changed) {
      const turn = addFeedbackTurn(id, {
        request: body.data.feedback,
        summary: revision.result.summary,
        changes: [],
        declined: revision.result.declined || 'Nothing needed changing for that.',
        revision: null,
      });
      return ok({ turn, rebuilt: false });
    }

    const version = saveRevision(id, 'portfolio', revision.portfolio);
    updateProject(id, { portfolio: revision.portfolio, error: null });

    const build = await buildSite({
      portfolio: revision.portfolio,
      assetsDir: assetsDir(id),
      outDir: buildDir(id),
      basePath: `/preview/${id}`,
    });

    if (!build.ok) {
      // The change was valid but didn't build. Roll back so they are never left
      // looking at a broken preview.
      updateProject(id, { portfolio: project.portfolio });
      await buildSite({
        portfolio: project.portfolio,
        assetsDir: assetsDir(id),
        outDir: buildDir(id),
        basePath: `/preview/${id}`,
      });

      const turn = addFeedbackTurn(id, {
        request: body.data.feedback,
        summary: '',
        changes: [],
        declined:
          "That change didn't work on your site, so I've put it back how it was. " +
          'Try describing it a different way?',
        revision: null,
      });
      return ok({ turn, rebuilt: false });
    }

    const review = await reviewPortfolio({
      portfolio: revision.portfolio,
      build: { ok: build.ok, log: build.log },
    });

    updateProject(id, {
      review,
      status: 'ready',
      lastBuiltAt: new Date().toISOString(),
    });

    const turn = addFeedbackTurn(id, {
      request: body.data.feedback,
      summary: revision.result.summary,
      changes: revision.result.changes,
      declined: '',
      revision: version,
    });

    return ok({ turn, rebuilt: true, review });
  } catch (error) {
    const message = describeError(error);
    return fail(message, 502);
  }
}
