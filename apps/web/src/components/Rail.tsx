export type StepId = 'upload' | 'brief' | 'interview' | 'theme' | 'publish';

const STEPS: { id: StepId; label: string }[] = [
  { id: 'upload', label: 'Your CV' },
  { id: 'brief', label: 'Check what we read' },
  { id: 'interview', label: 'A few questions' },
  { id: 'theme', label: 'Pick a look' },
  { id: 'publish', label: 'Preview & publish' },
];

/** Progress is shown so a student always knows how much is left. */
export function Rail({ current }: { current: StepId }) {
  const currentIndex = STEPS.findIndex((step) => step.id === current);

  return (
    <ol className="rail">
      {STEPS.map((step, index) => {
        const state =
          index < currentIndex ? 'done' : index === currentIndex ? 'active' : 'todo';
        return (
          <li
            key={step.id}
            className={`rail-step ${state === 'active' ? 'rail-step--active' : ''} ${
              state === 'done' ? 'rail-step--done' : ''
            }`}
            aria-current={state === 'active' ? 'step' : undefined}
          >
            <span className="rail-num" aria-hidden="true">
              {state === 'done' ? '✓' : index + 1}
            </span>
            {step.label}
          </li>
        );
      })}
    </ol>
  );
}
