import { createProject, listProjects } from '@/lib/store';
import { getUserId } from '@/lib/session';
import { ok } from '@/lib/api';

export const runtime = 'nodejs';

export async function GET() {
  const userId = await getUserId();
  const projects = listProjects(userId).map((p) => ({
    id: p.id,
    title: p.title,
    status: p.status,
    updatedAt: p.updatedAt,
  }));
  return ok({ projects });
}

export async function POST(request: Request) {
  const userId = await getUserId();
  const body = (await request.json().catch(() => ({}))) as { title?: string };
  const project = createProject(userId, body.title?.trim() || 'My portfolio');
  return ok({ id: project.id, status: project.status });
}
