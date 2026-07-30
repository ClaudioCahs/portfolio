import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { DATA_ROOT, DB_PATH } from './paths';

/**
 * SQLite for now. Every JSON column is stored as TEXT and validated with zod on
 * read, which keeps the storage layer identical on Postgres — switching is a
 * connection change plus `TEXT` becoming `JSONB`, not a rewrite. Validating on
 * read also means a schema change can never silently corrupt an old project;
 * it fails loudly at the boundary.
 */

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;

  mkdirSync(DATA_ROOT, { recursive: true });
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrate(db);
  return db;
}

function migrate(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id          TEXT PRIMARY KEY,
      email       TEXT,
      github_login TEXT,
      created_at  TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id              TEXT PRIMARY KEY,
      user_id         TEXT NOT NULL,
      title           TEXT NOT NULL,
      status          TEXT NOT NULL,
      brief           TEXT,
      interview_state TEXT,
      pending_batch   TEXT,
      spec            TEXT,
      portfolio       TEXT,
      review          TEXT,
      build_log       TEXT,
      error           TEXT,
      last_built_at   TEXT,
      created_at      TEXT NOT NULL,
      updated_at      TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);

    -- Mirrors the original pipeline's brief_v1 / spec_v2 file convention. Keeping
    -- every version gives history and undo without any extra machinery.
    CREATE TABLE IF NOT EXISTS revisions (
      id         TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      kind       TEXT NOT NULL,
      version    INTEGER NOT NULL,
      body       TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_revisions_project ON revisions(project_id, kind, version);

    CREATE TABLE IF NOT EXISTS assets (
      id          TEXT PRIMARY KEY,
      project_id  TEXT NOT NULL,
      kind        TEXT NOT NULL,
      filename    TEXT NOT NULL,
      mime_type   TEXT NOT NULL,
      size_bytes  INTEGER NOT NULL,
      alt         TEXT NOT NULL DEFAULT '',
      caption     TEXT NOT NULL DEFAULT '',
      site_path   TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_assets_project ON assets(project_id, kind);

    CREATE TABLE IF NOT EXISTS feedback_turns (
      id         TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      request    TEXT NOT NULL,
      summary    TEXT NOT NULL DEFAULT '',
      changes    TEXT NOT NULL DEFAULT '[]',
      declined   TEXT NOT NULL DEFAULT '',
      revision   INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_feedback_project ON feedback_turns(project_id, created_at);
  `);

  // Additive migrations for databases created by an earlier version. SQLite has
  // no IF NOT EXISTS for columns, so a duplicate-column error here is the
  // expected no-op.
  for (const statement of [`ALTER TABLE assets ADD COLUMN site_path TEXT NOT NULL DEFAULT ''`]) {
    try {
      database.exec(statement);
    } catch {
      /* already applied */
    }
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
}
