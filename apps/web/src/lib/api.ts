import { NextResponse } from 'next/server';
import { getProject, type ProjectRecord } from './store';
import { peekUserId } from './session';

/** Shared plumbing so every route handler reads the same way. */

export function ok<T>(data: T): NextResponse {
  return NextResponse.json(data);
}

export function fail(message: string, status = 400, extra?: unknown): NextResponse {
  return NextResponse.json({ error: message, detail: extra ?? null }, { status });
}

/**
 * Loads a project the caller is allowed to see. Returns a NextResponse on
 * failure so handlers can `if ('error' in result) return result.error`.
 */
export async function loadOwnedProject(
  projectId: string,
): Promise<{ project: ProjectRecord } | { error: NextResponse }> {
  const userId = await peekUserId();
  if (!userId) return { error: fail('Your session expired. Reload the page.', 401) };

  const project = getProject(projectId);
  if (!project) return { error: fail('That project no longer exists.', 404) };

  // Not-found rather than forbidden: a wrong owner shouldn't be able to confirm
  // that an id exists at all.
  if (project.userId !== userId) return { error: fail('That project no longer exists.', 404) };

  return { project };
}

/** Turns a thrown error into something a student can read. */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'MissingApiKeyError') return error.message;
    if (error.name === 'AiValidationError') {
      return "We couldn't get a usable answer from the assistant. Please try that step again.";
    }
    return error.message;
  }
  return String(error);
}
