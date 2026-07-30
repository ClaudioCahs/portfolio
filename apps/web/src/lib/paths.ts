import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * All mutable state lives under one directory so it's obvious what to back up,
 * what to gitignore, and what to delete when a student asks us to forget them.
 */
export const DATA_ROOT = resolve(process.env.PORTFOLIO_DATA_ROOT ?? '.data');

export const DB_PATH = join(DATA_ROOT, 'portfolio.db');

/** Uploaded CV, photos and other documents, exactly as the student sent them. */
export function uploadsDir(projectId: string): string {
  return join(DATA_ROOT, 'projects', projectId, 'uploads');
}

/** What the builder copies into the site root: cv.pdf, photos/, favicon.svg. */
export function assetsDir(projectId: string): string {
  return join(DATA_ROOT, 'projects', projectId, 'assets');
}

/** The built static site, served back through the preview route. */
export function buildDir(projectId: string): string {
  return join(DATA_ROOT, 'projects', projectId, 'site');
}

export function exportPath(projectId: string): string {
  return join(DATA_ROOT, 'projects', projectId, 'site.zip');
}

export function ensureProjectDirs(projectId: string): void {
  for (const dir of [uploadsDir(projectId), assetsDir(projectId), buildDir(projectId)]) {
    mkdirSync(dir, { recursive: true });
  }
}
