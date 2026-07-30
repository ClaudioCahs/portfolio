import { notFound } from 'next/navigation';
import { getProject, listFeedbackTurns } from '@/lib/store';
import { getUserId } from '@/lib/session';
import { ProjectFlow, type ProjectView } from '@/components/ProjectFlow';

export const dynamic = 'force-dynamic';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await getUserId();
  const project = getProject(id);

  // Same response for missing and not-yours, so an id can't be probed.
  if (!project || project.userId !== userId) notFound();

  const view: ProjectView = {
    id: project.id,
    title: project.title,
    status: project.status,
    brief: project.brief,
    pendingBatch: project.pendingBatch,
    spec: project.spec,
    portfolio: project.portfolio,
    review: project.review,
    lastBuiltAt: project.lastBuiltAt,
    feedbackTurns: listFeedbackTurns(project.id),
    error: project.error,
  };

  return <ProjectFlow project={view} />;
}
