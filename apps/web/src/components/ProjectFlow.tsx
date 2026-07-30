'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import type {
  Brief,
  FeedbackTurn,
  Portfolio,
  QuestionBatch,
  ReviewReport,
  Spec,
} from '@portfolio/schema';
import { Rail, type StepId } from './Rail';
import { UploadStep } from './steps/UploadStep';
import { BriefStep } from './steps/BriefStep';
import { InterviewStep } from './steps/InterviewStep';
import { ThemeStep } from './steps/ThemeStep';
import { PublishStep } from './steps/PublishStep';

export interface ProjectView {
  id: string;
  title: string;
  status: string;
  brief: Brief | null;
  pendingBatch: QuestionBatch | null;
  spec: Spec | null;
  portfolio: Portfolio | null;
  review: ReviewReport | null;
  lastBuiltAt: string | null;
  feedbackTurns: FeedbackTurn[];
  error: string | null;
}

/**
 * Decides which step the student is on from what the project actually has,
 * rather than from a stored cursor. Resuming after a week lands them exactly
 * where they left off with no extra bookkeeping.
 */
function stepFor(project: ProjectView, override: StepId | null): StepId {
  if (override) return override;
  if (!project.brief) return 'upload';
  if (!project.spec) return project.pendingBatch || project.status === 'interviewing' ? 'interview' : 'brief';
  if (!project.portfolio) return 'theme';
  return 'publish';
}

export function ProjectFlow({ project }: { project: ProjectView }) {
  const router = useRouter();
  const [override, setOverride] = useState<StepId | null>(null);
  const step = stepFor(project, override);

  const refresh = useCallback(
    (next: StepId | null = null) => {
      setOverride(next);
      router.refresh();
    },
    [router],
  );

  return (
    <main className={step === 'publish' ? 'shell' : 'shell shell--narrow'}>
      <Rail current={step} />

      {project.error && step !== 'publish' && (
        <p className="notice notice-error" style={{ marginBottom: '1.5rem' }}>
          {project.error}
        </p>
      )}

      {step === 'upload' && <UploadStep projectId={project.id} onDone={() => refresh('brief')} />}

      {step === 'brief' && project.brief && (
        <BriefStep
          projectId={project.id}
          brief={project.brief}
          onDone={() => refresh('interview')}
        />
      )}

      {step === 'interview' && (
        <InterviewStep
          projectId={project.id}
          initialBatch={project.pendingBatch}
          onDone={() => refresh('theme')}
        />
      )}

      {step === 'theme' && project.spec && (
        <ThemeStep
          projectId={project.id}
          vibe={project.spec.designIntent.vibe}
          onDone={() => refresh('publish')}
        />
      )}

      {step === 'publish' && project.portfolio && (
        <PublishStep
          projectId={project.id}
          portfolio={project.portfolio}
          review={project.review}
          lastBuiltAt={project.lastBuiltAt}
          feedbackTurns={project.feedbackTurns}
          onChanged={() => refresh('publish')}
        />
      )}
    </main>
  );
}
