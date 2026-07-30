'use client';

import { useState } from 'react';
import { SLOT_LABELS, type Portfolio, type Slot } from '@portfolio/schema';

interface Props {
  projectId: string;
  portfolio: Portfolio;
  onSaved: () => void | Promise<void>;
}

/**
 * Content editing without ever showing the underlying data.
 *
 * The student sees "Intro banner — headline, subhead" and edits the words. They
 * never see a slot type, a JSON key, or a schema error phrased as one. Reordering
 * and hiding sections is here too, because "move this up" and "I don't want this
 * page" are the two things people always want first.
 */
export function SectionEditor({ projectId, portfolio: initial, onSaved }: Props) {
  const [portfolio, setPortfolio] = useState<Portfolio>(initial);
  const [pageIndex, setPageIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string[] | null>(null);
  const [dirty, setDirty] = useState(false);

  const page = portfolio.pages[pageIndex];

  function mutate(update: (draft: Portfolio) => void) {
    setPortfolio((current) => {
      const draft = structuredClone(current) as Portfolio;
      update(draft);
      return draft;
    });
    setDirty(true);
  }

  function updateSlot(slotIndex: number, update: (slot: Slot) => void) {
    mutate((draft) => {
      const target = draft.pages[pageIndex]?.slots[slotIndex];
      if (target) update(target);
    });
  }

  function moveSlot(slotIndex: number, direction: -1 | 1) {
    mutate((draft) => {
      const slots = draft.pages[pageIndex]?.slots;
      if (!slots) return;
      const next = slotIndex + direction;
      if (next < 0 || next >= slots.length) return;
      const [moved] = slots.splice(slotIndex, 1);
      if (moved) slots.splice(next, 0, moved);
    });
  }

  function removeSlot(slotIndex: number) {
    mutate((draft) => {
      draft.pages[pageIndex]?.slots.splice(slotIndex, 1);
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portfolio }),
      });
      const payload = (await response.json()) as { error?: string; detail?: string[] };
      if (!response.ok) {
        setError(payload.detail ?? [payload.error ?? "That didn't save."]);
        return;
      }
      setDirty(false);
      await onSaved();
    } catch (cause) {
      setError([cause instanceof Error ? cause.message : String(cause)]);
    } finally {
      setBusy(false);
    }
  }

  if (!page) return null;

  return (
    <div className="stack">
      <div className="card">
        <label htmlFor="editor-page">Page</label>
        <select
          id="editor-page"
          value={pageIndex}
          onChange={(event) => setPageIndex(Number(event.target.value))}
        >
          {portfolio.pages.map((candidate, index) => (
            <option key={candidate.slug} value={index}>
              {candidate.title}
              {candidate.slug === '' ? ' (home)' : ''}
            </option>
          ))}
        </select>
      </div>

      {page.slots.map((slot, slotIndex) => (
        <div className="card" key={`${page.slug}-${slotIndex}`}>
          <div className="spread" style={{ marginBottom: '0.85rem' }}>
            <h3>{SLOT_LABELS[slot.type]}</h3>
            <div className="row">
              <button
                className="btn btn-ghost small"
                onClick={() => moveSlot(slotIndex, -1)}
                disabled={slotIndex === 0}
                aria-label="Move section up"
              >
                ↑
              </button>
              <button
                className="btn btn-ghost small"
                onClick={() => moveSlot(slotIndex, 1)}
                disabled={slotIndex === page.slots.length - 1}
                aria-label="Move section down"
              >
                ↓
              </button>
              <button
                className="btn btn-ghost small"
                onClick={() => removeSlot(slotIndex)}
                aria-label="Remove section"
              >
                Remove
              </button>
            </div>
          </div>

          <SlotFields slot={slot} onChange={(update) => updateSlot(slotIndex, update)} />
        </div>
      ))}

      {error && (
        <div className="notice notice-error">
          <strong>That didn't save.</strong>
          <ul style={{ marginTop: '0.4rem', paddingLeft: '1.1rem' }}>
            {error.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="row">
        <button className="btn btn-primary" onClick={save} disabled={busy || !dirty}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {busy ? 'Saving and rebuilding…' : dirty ? 'Save changes' : 'No changes to save'}
        </button>
      </div>
    </div>
  );
}

/**
 * Per-type fields. Only the text a student would actually want to change is
 * exposed — deep structural edits belong in a later, more careful iteration
 * rather than a generic key/value grid that would leak the data model.
 */
function SlotFields({ slot, onChange }: { slot: Slot; onChange: (fn: (slot: Slot) => void) => void }) {
  switch (slot.type) {
    case 'hero':
      return (
        <>
          <Field
            label="Headline"
            value={slot.content.headline}
            onChange={(value) =>
              onChange((draft) => {
                if (draft.type === 'hero') draft.content.headline = value;
              })
            }
          />
          <Field
            label="Below the headline"
            value={slot.content.subhead}
            multiline
            onChange={(value) =>
              onChange((draft) => {
                if (draft.type === 'hero') draft.content.subhead = value;
              })
            }
          />
        </>
      );

    case 'prose':
      return (
        <>
          <Field
            label="Heading"
            value={slot.content.heading}
            onChange={(value) =>
              onChange((draft) => {
                if (draft.type === 'prose') draft.content.heading = value;
              })
            }
          />
          <Field
            label="Text"
            value={slot.content.body}
            multiline
            rows={10}
            help="Leave a blank line between paragraphs. **bold** and *italic* work."
            onChange={(value) =>
              onChange((draft) => {
                if (draft.type === 'prose') draft.content.body = value;
              })
            }
          />
        </>
      );

    case 'card_grid':
      return (
        <div className="stack">
          {slot.content.items.map((item, index) => (
            <div key={index} style={{ borderTop: index ? '1px solid var(--border)' : 'none', paddingTop: index ? '1rem' : 0 }}>
              <Field
                label={`Card ${index + 1} title`}
                value={item.title}
                onChange={(value) =>
                  onChange((draft) => {
                    if (draft.type === 'card_grid') draft.content.items[index]!.title = value;
                  })
                }
              />
              {item.blurb !== undefined && (
                <Field
                  label="Short description"
                  value={item.blurb}
                  onChange={(value) =>
                    onChange((draft) => {
                      if (draft.type === 'card_grid') draft.content.items[index]!.blurb = value;
                    })
                  }
                />
              )}
              {item.description !== undefined && (
                <Field
                  label="Full description"
                  value={item.description}
                  multiline
                  rows={8}
                  onChange={(value) =>
                    onChange((draft) => {
                      if (draft.type === 'card_grid') draft.content.items[index]!.description = value;
                    })
                  }
                />
              )}
            </div>
          ))}
        </div>
      );

    case 'timeline':
      return (
        <div className="stack">
          {slot.content.items.map((item, index) => (
            <div key={index} style={{ borderTop: index ? '1px solid var(--border)' : 'none', paddingTop: index ? '1rem' : 0 }}>
              <Field
                label="Title"
                value={item.role}
                onChange={(value) =>
                  onChange((draft) => {
                    if (draft.type === 'timeline') draft.content.items[index]!.role = value;
                  })
                }
              />
              <Field
                label="Where"
                value={item.organization}
                onChange={(value) =>
                  onChange((draft) => {
                    if (draft.type === 'timeline') draft.content.items[index]!.organization = value;
                  })
                }
              />
              <Field
                label="When"
                value={item.dates}
                onChange={(value) =>
                  onChange((draft) => {
                    if (draft.type === 'timeline') draft.content.items[index]!.dates = value;
                  })
                }
              />
              <Field
                label="What you did"
                value={item.bullets.join('\n')}
                multiline
                rows={4}
                help="One point per line."
                onChange={(value) =>
                  onChange((draft) => {
                    if (draft.type === 'timeline') {
                      draft.content.items[index]!.bullets = value
                        .split('\n')
                        .map((line) => line.trim())
                        .filter(Boolean);
                    }
                  })
                }
              />
            </div>
          ))}
        </div>
      );

    case 'photo_gallery':
      return (
        <div className="stack">
          <p className="muted small">
            Descriptions are read aloud by screen readers. We wrote a first pass — correct
            anything that's off.
          </p>
          {slot.content.items.map((item, index) => (
            <div className="row" key={index}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.src}
                alt=""
                width={56}
                height={56}
                style={{ objectFit: 'cover', borderRadius: 6, flexShrink: 0 }}
              />
              <input
                type="text"
                value={item.alt}
                aria-label={`Description for photo ${index + 1}`}
                style={{ flex: 1 }}
                onChange={(event) =>
                  onChange((draft) => {
                    if (draft.type === 'photo_gallery')
                      draft.content.items[index]!.alt = event.target.value;
                  })
                }
              />
            </div>
          ))}
        </div>
      );

    default:
      return (
        <p className="muted small">
          This section is built from what you told us and doesn't have anything to edit here
          yet.
        </p>
      );
  }
}

function Field({
  label,
  value,
  onChange,
  multiline,
  rows,
  help,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  rows?: number;
  help?: string;
}) {
  const isDraft = value.startsWith('[DRAFT] ');
  const shown = isDraft ? value.slice('[DRAFT] '.length) : value;

  return (
    <div className="field">
      <label>
        {label}
        {isDraft && <span className="optional-tag">we wrote this — check it</span>}
      </label>
      {multiline ? (
        <textarea rows={rows ?? 5} value={shown} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input type="text" value={shown} onChange={(event) => onChange(event.target.value)} />
      )}
      {help && <p className="muted tiny" style={{ marginTop: '0.3rem' }}>{help}</p>}
    </div>
  );
}
