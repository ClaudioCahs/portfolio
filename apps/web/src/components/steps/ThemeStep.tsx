'use client';

import { useState } from 'react';
import { THEME_PRESETS, THEME_PRESET_IDS, type ThemePresetId } from '@portfolio/schema';

interface Props {
  projectId: string;
  vibe: string;
  onDone: () => void;
}

export function ThemeStep({ projectId, vibe, onDone }: Props) {
  const [selected, setSelected] = useState<ThemePresetId | 'generate'>('generate');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function apply() {
    setBusy(selected === 'generate' ? 'Putting a look together…' : 'Applying…');
    setError(null);
    try {
      const themeResponse = await fetch(`/api/projects/${projectId}/theme`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: selected }),
      });
      const themePayload = (await themeResponse.json()) as { error?: string };
      if (!themeResponse.ok) throw new Error(themePayload.error ?? "We couldn't apply that look.");

      setBusy('Building your site…');
      const buildResponse = await fetch(`/api/projects/${projectId}/build`, { method: 'POST' });
      const buildPayload = (await buildResponse.json()) as { error?: string };
      if (!buildResponse.ok) throw new Error(buildPayload.error ?? "Your site didn't build.");

      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(null);
    }
  }

  return (
    <div className="stack-lg">
      <div>
        <h1>Pick a look</h1>
        <p className="muted" style={{ marginTop: '0.5rem' }}>
          You can change this later, and tweak the colours once you see it.
        </p>
      </div>

      <div className="theme-grid">
        <button
          type="button"
          className={`theme-card ${selected === 'generate' ? 'theme-card--selected' : ''}`}
          onClick={() => setSelected('generate')}
          aria-pressed={selected === 'generate'}
        >
          <div
            className="theme-swatch"
            style={{
              background:
                'linear-gradient(135deg, var(--accent-soft), var(--surface-sunk) 60%, var(--accent-soft))',
            }}
          >
            <span style={{ fontSize: '1.5rem' }} aria-hidden="true">
              ✨
            </span>
          </div>
          <div className="theme-meta">
            <div style={{ fontWeight: 650 }}>Make one for me</div>
            <div className="muted tiny">
              {vibe ? `Based on "${vibe}"` : 'Based on what you told us'}
            </div>
          </div>
        </button>

        {THEME_PRESET_IDS.map((id) => {
          const preset = THEME_PRESETS[id];
          return (
            <button
              key={id}
              type="button"
              className={`theme-card ${selected === id ? 'theme-card--selected' : ''}`}
              onClick={() => setSelected(id)}
              aria-pressed={selected === id}
            >
              <div className="theme-swatch" style={{ background: preset.light.bg }}>
                <span className="theme-dot" style={{ background: preset.light.accent }} />
                <span className="theme-dot" style={{ background: preset.light.accent2 }} />
                <span
                  className="theme-dot"
                  style={{ background: preset.light.surface, border: `1px solid ${preset.light.border}` }}
                />
              </div>
              <div className="theme-meta">
                <div style={{ fontWeight: 650 }}>{preset.name}</div>
                <div className="muted tiny">
                  {preset.density === 'airy'
                    ? 'Roomy and calm'
                    : preset.density === 'compact'
                      ? 'Dense and efficient'
                      : 'Balanced spacing'}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {error && <p className="notice notice-error">{error}</p>}

      <div className="row">
        <button className="btn btn-primary btn-lg" onClick={apply} disabled={busy !== null}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {busy ?? 'Build my site'}
        </button>
      </div>

      <p className="muted tiny">
        Whatever you pick, we check that every colour combination is readable before it
        reaches your site.
      </p>
    </div>
  );
}
