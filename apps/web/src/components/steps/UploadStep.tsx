'use client';

import { useRef, useState } from 'react';
import { formatBytes, prepareImage } from '@/lib/images';

interface Props {
  projectId: string;
  onDone: () => void;
}

interface Progress {
  label: string;
  done: number;
  total: number;
}

export function UploadStep({ projectId, onDone }: Props) {
  const [cvName, setCvName] = useState<string | null>(null);
  const [photoCount, setPhotoCount] = useState(0);
  const [saved, setSaved] = useState(0);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const cvInput = useRef<HTMLInputElement>(null);

  async function send(kind: 'cv' | 'photo', file: File): Promise<void> {
    const form = new FormData();
    form.set('kind', kind);
    form.append('files', file);

    const response = await fetch(`/api/projects/${projectId}/upload`, {
      method: 'POST',
      body: form,
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) throw new Error(payload.error ?? `"${file.name}" didn't upload.`);
  }

  async function uploadCv(files: FileList | File[]) {
    const file = Array.from(files)[0];
    if (!file) return;

    setBusy('Uploading your CV…');
    setError(null);
    try {
      await send('cv', file);
      setCvName(file.name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  /**
   * One request per photo, shrinking each first.
   *
   * Sending them all in one request is what broke before: a batch of phone
   * photos exceeded the body limit and arrived truncated. One at a time also
   * means a single bad file doesn't lose the whole batch, and there's honest
   * progress to show.
   */
  async function uploadPhotos(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0) return;

    setError(null);
    let savedBytes = 0;
    const failed: string[] = [];

    for (const [index, original] of list.entries()) {
      setProgress({ label: 'Preparing', done: index, total: list.length });
      const { file, originalBytes } = await prepareImage(original);
      savedBytes += originalBytes - file.size;

      setProgress({ label: 'Uploading', done: index, total: list.length });
      try {
        await send('photo', file);
        setPhotoCount((count) => count + 1);
      } catch (cause) {
        failed.push(original.name);
        // Keep going — one rejected file shouldn't cost them the other four.
        console.error(cause);
      }
    }

    setProgress(null);
    setSaved((current) => current + Math.max(0, savedBytes));
    if (failed.length > 0) {
      setError(
        `${failed.length} photo${failed.length === 1 ? '' : 's'} couldn't be added ` +
          `(${failed.slice(0, 3).join(', ')}). The rest went through.`,
      );
    }
  }

  async function readCv() {
    setBusy('Reading your CV — this can take a minute…');
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/extract`, { method: 'POST' });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "We couldn't read that file.");
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(null);
    }
  }

  const working = busy !== null || progress !== null;

  return (
    <div className="stack-lg">
      <div>
        <h1>Start with your CV</h1>
        <p className="muted" style={{ marginTop: '0.5rem' }}>
          We'll read it so you don't have to type everything out. You'll get to check
          and correct all of it on the next screen.
        </p>
      </div>

      <div className="card">
        <h2>Your CV</h2>
        <p className="muted small" style={{ marginTop: '0.25rem', marginBottom: '1rem' }}>
          A PDF works best. Word documents and plain text are fine too.
        </p>

        <label
          className={`dropzone ${dragging ? 'dropzone--active' : ''}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void uploadCv(event.dataTransfer.files);
          }}
        >
          <input
            ref={cvInput}
            type="file"
            accept=".pdf,.txt,.md,.docx,application/pdf"
            className="sr-only"
            onChange={(event) => {
              if (event.target.files) void uploadCv(event.target.files);
            }}
          />
          {cvName ? (
            <>
              <div style={{ fontWeight: 650 }}>✓ {cvName}</div>
              <div className="muted small">Click to choose a different file</div>
            </>
          ) : (
            <>
              <div style={{ fontWeight: 650 }}>Drop your CV here, or click to choose</div>
              <div className="muted small">PDF, DOCX or TXT · up to 20 MB</div>
            </>
          )}
        </label>
      </div>

      <div className="card">
        <h2>
          Photos <span className="optional-tag">optional</span>
        </h2>
        <p className="muted small" style={{ marginTop: '0.25rem', marginBottom: '1rem' }}>
          Anything you'd want on the site — you, your work, places you've been. Pick as
          many as you like at once. We'll shrink them for the web and write descriptions
          so screen readers can follow along; you can edit those later.
        </p>

        <label className="dropzone">
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            disabled={working}
            onChange={(event) => {
              if (event.target.files) void uploadPhotos(event.target.files);
              event.target.value = '';
            }}
          />
          {progress ? (
            <>
              <div style={{ fontWeight: 650 }}>
                {progress.label} {progress.done + 1} of {progress.total}…
              </div>
              <div
                aria-hidden="true"
                style={{
                  marginTop: '0.75rem',
                  height: 6,
                  borderRadius: 999,
                  background: 'var(--surface-sunk)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${((progress.done + 1) / progress.total) * 100}%`,
                    background: 'var(--accent)',
                    transition: 'width 0.2s ease',
                  }}
                />
              </div>
            </>
          ) : photoCount > 0 ? (
            <>
              <div style={{ fontWeight: 650 }}>
                ✓ {photoCount} photo{photoCount === 1 ? '' : 's'} added — click to add more
              </div>
              {saved > 1024 * 100 && (
                <div className="muted small">Shrunk by {formatBytes(saved)} for the web</div>
              )}
            </>
          ) : (
            <div style={{ fontWeight: 650 }}>Add photos</div>
          )}
        </label>
      </div>

      {error && <p className="notice notice-error">{error}</p>}

      <div className="row">
        <button className="btn btn-primary btn-lg" onClick={readCv} disabled={!cvName || working}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {busy ?? 'Read my CV'}
        </button>
        {!cvName && <span className="muted small">Add your CV to continue.</span>}
      </div>
    </div>
  );
}
