'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function StartButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/projects', { method: 'POST' });
      if (!response.ok) throw new Error('We could not start a new site just now.');
      const { id } = (await response.json()) as { id: string };
      router.push(`/project/${id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <button className="btn btn-primary btn-lg" onClick={start} disabled={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : null}
        {busy ? 'Setting things up…' : 'Start building — it takes about 10 minutes'}
      </button>
      {error && <p className="notice notice-error">{error}</p>}
    </div>
  );
}
