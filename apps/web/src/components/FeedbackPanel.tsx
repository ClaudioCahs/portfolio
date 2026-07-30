'use client';

import { useEffect, useRef, useState } from 'react';
import type { FeedbackTurn } from '@portfolio/schema';

interface Props {
  projectId: string;
  initialTurns: FeedbackTurn[];
  onRevised: () => void | Promise<void>;
}

/**
 * "Anything you'd change?" — the loop that turns a finished site into their site.
 *
 * Deliberately a conversation rather than a form. By this point they are looking
 * at something real, and what they have is a reaction: too formal, too long,
 * wrong order. Asking them to translate that into which field to edit is asking
 * them to do our job.
 */
const SUGGESTIONS = [
  'Make the intro shorter',
  'Sound more casual',
  'Use warmer colours',
  'Move the photos further up',
  'Add a section about my hobbies',
];

export function FeedbackPanel({ projectId, initialTurns, onRevised }: Props) {
  const [turns, setTurns] = useState<FeedbackTurn[]>(initialTurns);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length, busy]);

  async function send(text: string) {
    const request = text.trim();
    if (!request || busy) return;

    setDraft('');
    setBusy(true);
    setError(null);

    try {
      const response = await fetch(`/api/projects/${projectId}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedback: request }),
      });
      const payload = (await response.json()) as {
        turn?: FeedbackTurn;
        rebuilt?: boolean;
        error?: string;
      };

      if (!response.ok || !payload.turn) {
        throw new Error(payload.error ?? "That didn't go through. Try again?");
      }

      setTurns((current) => [...current, payload.turn!]);
      if (payload.rebuilt) await onRevised();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      // Give them their words back so a failure doesn't cost them the typing.
      setDraft(request);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2>Anything you'd change?</h2>
      <p className="muted small" style={{ marginTop: '0.25rem', marginBottom: '1rem' }}>
        Tell me in your own words and I'll update the site. Nothing is final — you can
        keep going until it feels right.
      </p>

      <div className="chat">
        {turns.length === 0 && !busy && (
          <p className="chat-empty">
            Have a look at your site above, then say what you'd like different.
          </p>
        )}

        {turns.map((turn) => (
          <div key={turn.id} style={{ display: 'contents' }}>
            <div className="bubble bubble-user">{turn.request}</div>
            <div className="bubble bubble-agent">
              {turn.declined || turn.summary}
              {turn.changes.length > 0 && (
                <ul className="bubble-changes">
                  {turn.changes.map((change, index) => (
                    <li key={index}>{change}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="bubble bubble-agent">
            <span className="spinner" aria-hidden="true" /> Making that change and
            rebuilding your site…
          </div>
        )}

        <div ref={endRef} />
      </div>

      {turns.length === 0 && !busy && (
        <div className="suggestions">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="suggestion"
              onClick={() => void send(suggestion)}
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="notice notice-error" style={{ marginTop: '0.75rem' }}>
          {error}
        </p>
      )}

      <form
        className="chat-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send(draft);
        }}
      >
        <textarea
          value={draft}
          rows={2}
          disabled={busy}
          placeholder="e.g. the about section is too long, and I'd like it less formal"
          aria-label="What would you like changed?"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends, Shift+Enter for a new line — what people expect from
            // anything that looks like a message box.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void send(draft);
            }
          }}
        />
        <button className="btn btn-primary" type="submit" disabled={busy || !draft.trim()}>
          {busy ? <span className="spinner" aria-hidden="true" /> : 'Send'}
        </button>
      </form>

      <p className="muted tiny" style={{ marginTop: '0.6rem' }}>
        Changes take a minute or so. I won't make anything up — if I need a detail you
        haven't given me, I'll ask.
      </p>
    </div>
  );
}
