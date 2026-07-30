import { safeParsePortfolio } from '@portfolio/schema';
import { deleteProject, saveRevision, updateProject } from '@/lib/store';
import { fail, loadOwnedProject, ok } from '@/lib/api';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;
  return ok(result.project);
}

/**
 * The editor's write path. Every save is validated and versioned, so a bad edit
 * fails with a field path rather than producing a broken site, and the previous
 * version is always one row away.
 */
export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;

  const body = (await request.json().catch(() => null)) as
    | { portfolio?: unknown; title?: string }
    | null;
  if (!body) return fail('That request body was not valid JSON.');

  if (body.portfolio !== undefined) {
    const parsed = safeParsePortfolio(body.portfolio);
    if (!parsed.ok) {
      return fail("That change didn't save — something in the content is invalid.", 422, parsed.errors);
    }
    saveRevision(id, 'portfolio', parsed.data);
    updateProject(id, { portfolio: parsed.data, review: null });
  }

  if (body.title !== undefined) {
    updateProject(id, { title: body.title.trim() || 'My portfolio' });
  }

  const updated = await loadOwnedProject(id);
  if ('error' in updated) return updated.error;
  return ok(updated.project);
}

export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;

  // Deletes the row and, via ON DELETE CASCADE, its revisions and assets.
  // The uploaded files are removed by the retention job; see PLAN.md.
  deleteProject(id);
  return ok({ deleted: true });
}
