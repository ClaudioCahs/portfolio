import {
  Brief,
  FeedbackTurn,
  ReviewReport,
  Spec,
  parsePortfolio,
  type Brief as BriefType,
  type Portfolio,
  type QuestionBatch,
  type FeedbackTurn as FeedbackTurnType,
  type ReviewReport as ReviewReportType,
  type Spec as SpecType,
} from '@portfolio/schema';
import type { InterviewState } from '@portfolio/ai';
import { getDb, newId, nowIso } from './db';
import { ensureProjectDirs } from './paths';

/**
 * The repository layer. Every JSON column is parsed through its schema on read,
 * so nothing downstream ever handles a half-valid project.
 */

export const PROJECT_STATUSES = [
  'new',
  'extracted',
  'interviewing',
  'building',
  'ready',
  'published',
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface ProjectRecord {
  id: string;
  userId: string;
  title: string;
  status: ProjectStatus;
  brief: BriefType | null;
  interviewState: InterviewState | null;
  pendingBatch: QuestionBatch | null;
  spec: SpecType | null;
  portfolio: Portfolio | null;
  review: ReviewReportType | null;
  buildLog: string | null;
  error: string | null;
  lastBuiltAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ProjectRow {
  id: string;
  user_id: string;
  title: string;
  status: string;
  brief: string | null;
  interview_state: string | null;
  pending_batch: string | null;
  spec: string | null;
  portfolio: string | null;
  review: string | null;
  build_log: string | null;
  error: string | null;
  last_built_at: string | null;
  created_at: string;
  updated_at: string;
}

function parseJson<T>(raw: string | null, parse: (value: unknown) => T): T | null {
  if (!raw) return null;
  try {
    return parse(JSON.parse(raw));
  } catch {
    // A row written by an older schema shouldn't take down the whole project
    // page — the stage that owns it will regenerate it.
    return null;
  }
}

function hydrate(row: ProjectRow): ProjectRecord {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    status: row.status as ProjectStatus,
    brief: parseJson(row.brief, (v) => Brief.parse(v)),
    interviewState: parseJson(row.interview_state, (v) => v as InterviewState),
    pendingBatch: parseJson(row.pending_batch, (v) => v as QuestionBatch),
    spec: parseJson(row.spec, (v) => Spec.parse(v)),
    portfolio: parseJson(row.portfolio, (v) => parsePortfolio(v)),
    review: parseJson(row.review, (v) => ReviewReport.parse(v)),
    buildLog: row.build_log,
    error: row.error,
    lastBuiltAt: row.last_built_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export function ensureUser(id: string): void {
  getDb()
    .prepare('INSERT OR IGNORE INTO users (id, created_at) VALUES (?, ?)')
    .run(id, nowIso());
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export function createProject(userId: string, title: string): ProjectRecord {
  ensureUser(userId);
  const id = newId('proj');
  const now = nowIso();

  getDb()
    .prepare(
      `INSERT INTO projects (id, user_id, title, status, created_at, updated_at)
       VALUES (?, ?, ?, 'new', ?, ?)`,
    )
    .run(id, userId, title, now, now);

  ensureProjectDirs(id);
  return getProject(id)!;
}

export function getProject(id: string): ProjectRecord | null {
  const row = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(id) as
    | ProjectRow
    | undefined;
  return row ? hydrate(row) : null;
}

export function listProjects(userId: string): ProjectRecord[] {
  const rows = getDb()
    .prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as ProjectRow[];
  return rows.map(hydrate);
}

type Updatable = Partial<{
  title: string;
  status: ProjectStatus;
  brief: BriefType | null;
  interviewState: InterviewState | null;
  pendingBatch: QuestionBatch | null;
  spec: SpecType | null;
  portfolio: Portfolio | null;
  review: ReviewReportType | null;
  buildLog: string | null;
  error: string | null;
  lastBuiltAt: string | null;
}>;

const COLUMN: Record<keyof Updatable, string> = {
  title: 'title',
  status: 'status',
  brief: 'brief',
  interviewState: 'interview_state',
  pendingBatch: 'pending_batch',
  spec: 'spec',
  portfolio: 'portfolio',
  review: 'review',
  buildLog: 'build_log',
  error: 'error',
  lastBuiltAt: 'last_built_at',
};

const JSON_FIELDS = new Set<keyof Updatable>([
  'brief',
  'interviewState',
  'pendingBatch',
  'spec',
  'portfolio',
  'review',
]);

export function updateProject(id: string, patch: Updatable): ProjectRecord | null {
  const entries = Object.entries(patch) as [keyof Updatable, unknown][];
  if (entries.length === 0) return getProject(id);

  const sets: string[] = [];
  const values: unknown[] = [];

  for (const [key, value] of entries) {
    sets.push(`${COLUMN[key]} = ?`);
    values.push(
      value === null || value === undefined
        ? null
        : JSON_FIELDS.has(key)
          ? JSON.stringify(value)
          : value,
    );
  }

  sets.push('updated_at = ?');
  values.push(nowIso(), id);

  getDb()
    .prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`)
    .run(...values);

  return getProject(id);
}

export function deleteProject(id: string): void {
  getDb().prepare('DELETE FROM projects WHERE id = ?').run(id);
}

// ---------------------------------------------------------------------------
// Revisions — history and undo, mirroring the pipeline's brief_v1/spec_v2 files
// ---------------------------------------------------------------------------

export type RevisionKind = 'brief' | 'spec' | 'portfolio';

export function saveRevision(projectId: string, kind: RevisionKind, body: unknown): number {
  const db = getDb();
  const row = db
    .prepare(
      'SELECT COALESCE(MAX(version), 0) AS latest FROM revisions WHERE project_id = ? AND kind = ?',
    )
    .get(projectId, kind) as { latest: number };

  const version = row.latest + 1;
  db.prepare(
    `INSERT INTO revisions (id, project_id, kind, version, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(newId('rev'), projectId, kind, version, JSON.stringify(body), nowIso());

  return version;
}

export function listRevisions(
  projectId: string,
  kind: RevisionKind,
): { version: number; createdAt: string }[] {
  return getDb()
    .prepare(
      'SELECT version, created_at AS createdAt FROM revisions WHERE project_id = ? AND kind = ? ORDER BY version DESC',
    )
    .all(projectId, kind) as { version: number; createdAt: string }[];
}

export function getRevision(
  projectId: string,
  kind: RevisionKind,
  version: number,
): unknown | null {
  const row = getDb()
    .prepare('SELECT body FROM revisions WHERE project_id = ? AND kind = ? AND version = ?')
    .get(projectId, kind, version) as { body: string } | undefined;
  return row ? JSON.parse(row.body) : null;
}

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

export type AssetKind = 'cv' | 'photo' | 'document' | 'avatar';

export interface AssetRecord {
  id: string;
  projectId: string;
  kind: AssetKind;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  alt: string;
  caption: string;
  /** Path the built site references, e.g. /photos/photo-01.jpg. */
  sitePath: string;
  createdAt: string;
}

export function addAsset(
  projectId: string,
  asset: Omit<AssetRecord, 'id' | 'projectId' | 'createdAt' | 'alt' | 'caption'> &
    Partial<Pick<AssetRecord, 'alt' | 'caption'>>,
): AssetRecord {
  const id = newId('asset');
  getDb()
    .prepare(
      `INSERT INTO assets (id, project_id, kind, filename, mime_type, size_bytes, alt, caption, site_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      projectId,
      asset.kind,
      asset.filename,
      asset.mimeType,
      asset.sizeBytes,
      asset.alt ?? '',
      asset.caption ?? '',
      asset.sitePath,
      nowIso(),
    );
  return listAssets(projectId).find((a) => a.id === id)!;
}

export function listAssets(projectId: string, kind?: AssetKind): AssetRecord[] {
  const rows = kind
    ? (getDb()
        .prepare('SELECT * FROM assets WHERE project_id = ? AND kind = ? ORDER BY created_at')
        .all(projectId, kind) as Record<string, never>[])
    : (getDb()
        .prepare('SELECT * FROM assets WHERE project_id = ? ORDER BY created_at')
        .all(projectId) as Record<string, never>[]);

  return rows.map((row: Record<string, unknown>) => ({
    id: row.id as string,
    projectId: row.project_id as string,
    kind: row.kind as AssetKind,
    filename: row.filename as string,
    mimeType: row.mime_type as string,
    sizeBytes: row.size_bytes as number,
    alt: row.alt as string,
    caption: row.caption as string,
    sitePath: (row.site_path as string) ?? '',
    createdAt: row.created_at as string,
  }));
}

export function updateAsset(id: string, patch: { alt?: string; caption?: string }): void {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.alt !== undefined) {
    sets.push('alt = ?');
    values.push(patch.alt);
  }
  if (patch.caption !== undefined) {
    sets.push('caption = ?');
    values.push(patch.caption);
  }
  if (sets.length === 0) return;
  values.push(id);
  getDb()
    .prepare(`UPDATE assets SET ${sets.join(', ')} WHERE id = ?`)
    .run(...values);
}

// ---------------------------------------------------------------------------
// Feedback conversation
// ---------------------------------------------------------------------------

export function addFeedbackTurn(
  projectId: string,
  turn: Omit<FeedbackTurnType, 'id' | 'createdAt'>,
): FeedbackTurnType {
  const id = newId('fb');
  const createdAt = nowIso();

  getDb()
    .prepare(
      `INSERT INTO feedback_turns (id, project_id, request, summary, changes, declined, revision, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      projectId,
      turn.request,
      turn.summary,
      JSON.stringify(turn.changes),
      turn.declined,
      turn.revision,
      createdAt,
    );

  return { ...turn, id, createdAt };
}

export function listFeedbackTurns(projectId: string): FeedbackTurnType[] {
  const rows = getDb()
    .prepare('SELECT * FROM feedback_turns WHERE project_id = ? ORDER BY created_at')
    .all(projectId) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: row.id as string,
    request: row.request as string,
    summary: row.summary as string,
    changes: JSON.parse((row.changes as string) || '[]') as string[],
    declined: row.declined as string,
    revision: (row.revision as number | null) ?? null,
    createdAt: row.created_at as string,
  }));
}
