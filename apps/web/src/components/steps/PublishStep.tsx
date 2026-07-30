'use client';

import { useState } from 'react';
import type { FeedbackTurn, Portfolio, ReviewReport } from '@portfolio/schema';
import { SectionEditor } from '../SectionEditor';
import { FeedbackPanel } from '../FeedbackPanel';

interface Props {
  projectId: string;
  portfolio: Portfolio;
  review: ReviewReport | null;
  lastBuiltAt: string | null;
  feedbackTurns: FeedbackTurn[];
  onChanged: () => void;
}

const SEVERITY_COPY = {
  blocker: 'Worth fixing',
  suggestion: 'Suggestion',
  nitpick: 'Polish',
} as const;

export function PublishStep({
  projectId,
  portfolio,
  review,
  lastBuiltAt,
  feedbackTurns,
  onChanged,
}: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frameKey, setFrameKey] = useState(0);
  const [editing, setEditing] = useState(false);

  async function rebuild() {
    setBusy('Rebuilding…');
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/build`, { method: 'POST' });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Your site didn't build.");
      setFrameKey((key) => key + 1);
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  const blockers = review?.findings.filter((f) => f.severity === 'blocker') ?? [];

  return (
    <div className="stack-lg">
      <div className="spread">
        <div>
          <h1>Your site</h1>
          <p className="muted" style={{ marginTop: '0.4rem' }}>
            {lastBuiltAt
              ? `Last built ${new Date(lastBuiltAt).toLocaleTimeString()}`
              : 'Not built yet'}
          </p>
        </div>
        <div className="row">
          <button className="btn btn-secondary" onClick={() => setEditing((v) => !v)}>
            {editing ? 'Done editing' : 'Edit content'}
          </button>
          <a
            className="btn btn-secondary"
            href={`/preview/${projectId}/`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open full size ↗
          </a>
        </div>
      </div>

      {editing ? (
        <SectionEditor
          projectId={projectId}
          portfolio={portfolio}
          onSaved={async () => {
            await rebuild();
          }}
        />
      ) : (
        <iframe
          key={frameKey}
          className="preview-frame"
          src={`/preview/${projectId}/`}
          title="Preview of your site"
        />
      )}

      {error && <p className="notice notice-error">{error}</p>}

      {!editing && (
        <FeedbackPanel
          projectId={projectId}
          initialTurns={feedbackTurns}
          onRevised={async () => {
            // The site was rebuilt server-side; force the iframe to re-fetch.
            setFrameKey((key) => key + 1);
            onChanged();
          }}
        />
      )}

      {review && (
        <div className="card">
          <div className="spread" style={{ marginBottom: '0.75rem' }}>
            <h2>How it looks to us</h2>
            <button className="btn btn-ghost small" onClick={rebuild} disabled={busy !== null}>
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              {busy ?? 'Check again'}
            </button>
          </div>

          <p style={{ marginBottom: review.findings.length > 0 ? '1rem' : 0 }}>{review.summary}</p>

          {review.findings.map((finding, index) => (
            <div className="finding" key={index}>
              <span className={`pill pill-${finding.severity}`}>
                {SEVERITY_COPY[finding.severity]}
              </span>
              <div>
                <div style={{ fontWeight: 600 }}>{finding.message}</div>
                {finding.suggestion && (
                  <div className="muted small" style={{ marginTop: '0.15rem', whiteSpace: 'pre-wrap' }}>
                    {finding.suggestion}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h2>Publish it</h2>
        <p className="muted small" style={{ marginTop: '0.3rem', marginBottom: '1.25rem' }}>
          {blockers.length > 0
            ? "There are a couple of things worth fixing first, but nothing's stopping you."
            : 'Your site is ready to go.'}
        </p>

        <div className="stack">
          <div className="spread">
            <div>
              <div style={{ fontWeight: 650 }}>Download it</div>
              <div className="muted small">
                The whole site as a ZIP. Host it anywhere, or just keep it.
              </div>
            </div>
            <a className="btn btn-primary" href={`/api/projects/${projectId}/export`}>
              Download ZIP
            </a>
          </div>

          <div className="spread" style={{ opacity: 0.55 }}>
            <div>
              <div style={{ fontWeight: 650 }}>Push to GitHub</div>
              <div className="muted small">
                Creates a repo in your account and turns on GitHub Pages. Coming next.
              </div>
            </div>
            <button className="btn btn-secondary" disabled>
              Connect GitHub
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
