'use client';

import { useCallback, useEffect, useState } from 'react';
import { PHASE_LABELS, type Answer, type QuestionBatch } from '@portfolio/schema';

interface Props {
  projectId: string;
  initialBatch: QuestionBatch | null;
  onDone: () => void;
}

type Draft = Record<string, { values: string[]; text: string }>;

/**
 * The interview UI.
 *
 * The model sends a batch of questions as data and this renders it as a form.
 * Deliberately not a chat: a chat makes people feel they have to be articulate,
 * and a form with good options makes the same information easy to give.
 */
export function InterviewStep({ projectId, initialBatch, onDone }: Props) {
  const [batch, setBatch] = useState<QuestionBatch | null>(initialBatch);
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(!initialBatch);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);

  const send = useCallback(
    async (answers?: Answer[]) => {
      setBusy(true);
      setError(null);
      try {
        const response = await fetch(`/api/projects/${projectId}/interview`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(answers ? { answers } : {}),
        });
        const payload = (await response.json()) as {
          kind?: 'questions' | 'spec';
          batch?: QuestionBatch;
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error ?? 'Something went wrong.');

        if (payload.kind === 'questions' && payload.batch) {
          setBatch(payload.batch);
          setDraft({});
          setMissing([]);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          onDone();
          return;
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setBusy(false);
      }
    },
    [projectId, onDone],
  );

  // Kick off the first batch when arriving with nothing pending.
  useEffect(() => {
    if (!initialBatch) void send();
  }, [initialBatch, send]);

  function setValue(questionId: string, patch: Partial<{ values: string[]; text: string }>) {
    setDraft((current) => ({
      ...current,
      [questionId]: {
        values: patch.values ?? current[questionId]?.values ?? [],
        text: patch.text ?? current[questionId]?.text ?? '',
      },
    }));
    setMissing((current) => current.filter((id) => id !== questionId));
  }

  function submit() {
    if (!batch) return;

    const unanswered = batch.questions
      .filter((question) => {
        if (!question.required) return false;
        const entry = draft[question.id];
        return !entry || (entry.values.length === 0 && entry.text.trim() === '');
      })
      .map((question) => question.id);

    if (unanswered.length > 0) {
      setMissing(unanswered);
      return;
    }

    const answers: Answer[] = batch.questions.map((question) => {
      const entry = draft[question.id];
      const empty = !entry || (entry.values.length === 0 && entry.text.trim() === '');
      return {
        questionId: question.id,
        values: entry?.values ?? [],
        text: entry?.text ?? '',
        skipped: empty,
      };
    });

    void send(answers);
  }

  if (!batch) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
        <span className="spinner" aria-hidden="true" />
        <p style={{ marginTop: '1rem', fontWeight: 600 }}>Reading your CV and thinking of questions…</p>
        <p className="muted small">This takes a few seconds.</p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <div>
        <p className="muted small" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 650 }}>
          {PHASE_LABELS[batch.phase]}
        </p>
        <h1 style={{ marginTop: '0.35rem' }}>{batch.intro || 'A few questions'}</h1>
      </div>

      <div className="card">
        {batch.questions.map((question) => {
          const entry = draft[question.id] ?? { values: [], text: '' };
          const isMissing = missing.includes(question.id);

          return (
            <fieldset key={question.id} className="question" style={{ border: 'none' }}>
              <legend className="question-text">
                {question.text}
                {!question.required && <span className="optional-tag">optional</span>}
              </legend>
              {question.help && <p className="question-help">{question.help}</p>}

              {(question.kind === 'single' || question.kind === 'multi') && (
                <div className="choices">
                  {question.options.map((option) => {
                    const selected = entry.values.includes(option.value);
                    return (
                      <label
                        key={option.value}
                        className={`choice ${selected ? 'choice--selected' : ''}`}
                      >
                        <input
                          type={question.kind === 'single' ? 'radio' : 'checkbox'}
                          name={question.id}
                          checked={selected}
                          onChange={() => {
                            if (question.kind === 'single') {
                              setValue(question.id, { values: [option.value] });
                            } else {
                              setValue(question.id, {
                                values: selected
                                  ? entry.values.filter((v) => v !== option.value)
                                  : [...entry.values, option.value],
                              });
                            }
                          }}
                        />
                        <span>
                          <span className="choice-label">{option.label}</span>
                          {option.description && (
                            <span className="choice-desc" style={{ display: 'block' }}>
                              {option.description}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}

                  <div style={{ marginTop: '0.35rem' }}>
                    <label htmlFor={`${question.id}-other`} className="muted small">
                      Something else? Tell us in your own words.
                    </label>
                    <input
                      id={`${question.id}-other`}
                      type="text"
                      value={entry.text}
                      placeholder={question.placeholder || 'Optional'}
                      onChange={(event) => setValue(question.id, { text: event.target.value })}
                    />
                  </div>
                </div>
              )}

              {question.kind === 'text' && (
                <input
                  type="text"
                  value={entry.text}
                  placeholder={question.placeholder}
                  aria-invalid={isMissing}
                  onChange={(event) => setValue(question.id, { text: event.target.value })}
                />
              )}

              {question.kind === 'long_text' && (
                <textarea
                  value={entry.text}
                  placeholder={question.placeholder}
                  aria-invalid={isMissing}
                  onChange={(event) => setValue(question.id, { text: event.target.value })}
                />
              )}

              {isMissing && (
                <p className="small" style={{ color: 'var(--danger)', marginTop: '0.4rem' }}>
                  We need this one to carry on.
                </p>
              )}
            </fieldset>
          );
        })}
      </div>

      {error && <p className="notice notice-error">{error}</p>}

      <div className="row">
        <button className="btn btn-primary btn-lg" onClick={submit} disabled={busy}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {busy ? 'Thinking…' : 'Continue'}
        </button>
        <span className="muted small">
          Anything marked optional can be left blank — we'll work around it.
        </span>
      </div>
    </div>
  );
}
