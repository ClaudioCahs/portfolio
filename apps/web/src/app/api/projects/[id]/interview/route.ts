import { advanceInterview, recordAnswers, startInterview } from '@portfolio/ai';
import { Answer } from '@portfolio/schema';
import { z } from 'zod';
import { listAssets, saveRevision, updateProject } from '@/lib/store';
import { describeError, fail, loadOwnedProject, ok } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 180;

type Params = { params: Promise<{ id: string }> };

const Body = z.object({
  answers: z.array(Answer).optional(),
});

/**
 * Stage 2: one interview turn.
 *
 * POST with no body starts (or resumes) the interview. POST with answers
 * records them and asks the next question. Because the whole conversation is
 * persisted after every turn, a student can close the tab and come back — the
 * interview picks up exactly where it stopped.
 */
export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;
  const project = result.project;

  if (!project.brief) return fail('We need to read your CV first.', 409);

  const body = Body.safeParse(await request.json().catch(() => ({})));
  if (!body.success) return fail('Those answers were malformed.');

  try {
    let state = project.interviewState;

    if (!state) {
      state = startInterview(project.brief, photoContext(id));
    } else if (body.data.answers && body.data.answers.length > 0) {
      state = recordAnswers(state, body.data.answers);
    } else if (project.pendingBatch) {
      // Resuming with questions still outstanding — hand back the same batch
      // rather than asking the model to invent a new one.
      return ok({ kind: 'questions', batch: project.pendingBatch });
    }

    const step = await advanceInterview(state);

    if (step.kind === 'questions') {
      updateProject(id, {
        interviewState: step.state,
        pendingBatch: step.batch,
        status: 'interviewing',
        error: null,
      });
      return ok({ kind: 'questions', batch: step.batch });
    }

    saveRevision(id, 'spec', step.spec);
    updateProject(id, {
      interviewState: step.state,
      pendingBatch: null,
      spec: step.spec,
      status: 'interviewing',
      error: null,
    });
    return ok({ kind: 'spec', spec: step.spec });
  } catch (error) {
    const message = describeError(error);
    updateProject(id, { error: message });
    return fail(message, 502);
  }
}

/** Start over from the first question, keeping the brief. */
export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;

  updateProject(id, {
    interviewState: null,
    pendingBatch: null,
    spec: null,
    status: 'extracted',
    error: null,
  });
  return ok({ reset: true });
}

/** Describes the uploaded photos for the interviewer, with the paths a gallery needs. */
function photoContext(projectId: string): string {
  const photos = listAssets(projectId, 'photo');
  if (photos.length === 0) return 'They uploaded no photos, so do not include a photo gallery.';

  const lines = photos
    .filter((photo) => photo.sitePath)
    .map((photo) => `  - ${photo.sitePath}: ${photo.alt || '(no description yet)'}`);

  return (
    `They uploaded ${photos.length} photo${photos.length === 1 ? '' : 's'}. If you build a ` +
    `photo gallery, use exactly these paths and descriptions:\n${lines.join('\n')}`
  );
}
