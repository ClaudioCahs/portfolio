'use client';

import { useState, type ReactNode } from 'react';

interface Props {
  title: string;
  /** Shown next to the heading, e.g. "3 roles". */
  count?: string;
  /** Read-only view. This is what people see by default. */
  children: ReactNode;
  /** Form shown once they click Edit. */
  edit: ReactNode;
  /** Shown in place of the list when there's nothing yet. */
  empty?: string;
  isEmpty?: boolean;
  onAdd?: () => void;
  addLabel?: string;
}

/**
 * A section of the CV review that reads nicely until you want to change it.
 *
 * The summary view is the default because most of what we extracted is
 * correct, and a screen of input boxes makes it look like homework. Edit turns
 * that section — and only that section — into a form.
 */
export function EditableSection({
  title,
  count,
  children,
  edit,
  empty,
  isEmpty,
  onAdd,
  addLabel = 'Add',
}: Props) {
  const [editing, setEditing] = useState(false);

  return (
    <div className="card">
      <div className="section-head">
        <h2>
          {title}
          {count && (
            <span className="muted small" style={{ fontWeight: 400 }}>
              {' '}
              ({count})
            </span>
          )}
        </h2>
        <div className="row">
          {editing && onAdd && (
            <button className="btn btn-ghost small" onClick={onAdd}>
              + {addLabel}
            </button>
          )}
          <button
            className="btn btn-secondary small"
            onClick={() => setEditing((value) => !value)}
            aria-expanded={editing}
          >
            {editing ? 'Done' : 'Edit'}
          </button>
        </div>
      </div>

      {isEmpty && !editing ? (
        <div className="stack">
          <p className="muted small">{empty}</p>
          {onAdd && (
            <div>
              <button
                className="btn btn-secondary small"
                onClick={() => {
                  setEditing(true);
                  onAdd();
                }}
              >
                + {addLabel}
              </button>
            </div>
          )}
        </div>
      ) : editing ? (
        edit
      ) : (
        children
      )}
    </div>
  );
}

/** Small labelled input, used throughout the edit forms. */
export function Input({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function TextArea({
  label,
  value,
  onChange,
  rows = 4,
  help,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  help?: string;
  placeholder?: string;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <textarea
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {help && (
        <p className="muted tiny" style={{ marginTop: '0.3rem' }}>
          {help}
        </p>
      )}
    </div>
  );
}

export function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <div className="entry-actions">
      <button className="btn btn-ghost small" onClick={onClick}>
        Remove {label}
      </button>
    </div>
  );
}
