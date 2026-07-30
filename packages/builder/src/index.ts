import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm, cp, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import archiver from 'archiver';
import { parsePortfolio, stripDraftMarkers, type Portfolio } from '@portfolio/schema';

const here = dirname(fileURLToPath(import.meta.url));
/** packages/builder/dist -> packages/template */
const TEMPLATE_DIR = resolve(here, '../../template');

export interface BuildRequest {
  /** Validated before anything is written to disk. */
  portfolio: Portfolio | unknown;
  /** User assets copied into the site root: cv.pdf, photos/, favicon.svg. */
  assetsDir?: string;
  outDir: string;
  /** Absolute origin for canonical URLs and OG tags. */
  siteUrl?: string;
  /**
   * Sub-path the site will be served from, e.g. '/preview/proj_abc' or
   * '/my-portfolio' for a GitHub Pages project site. Defaults to the domain root.
   */
  basePath?: string;
}

export interface BuildResult {
  ok: boolean;
  outDir: string;
  durationMs: number;
  /** Combined stdout+stderr. Shown to the user only when the build fails. */
  log: string;
  error?: string;
}

/**
 * Astro keeps its cache in the template directory, so two concurrent builds
 * would race over the same files. Builds are quick (~1.5s), so serialising them
 * behind one promise chain is simpler and safer than per-build worktrees.
 * If throughput ever becomes the bottleneck, the fix is a pool of template
 * copies, not removing this lock.
 */
let buildQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = buildQueue.then(task, task);
  buildQueue = run.catch(() => undefined);
  return run;
}

export async function buildSite(request: BuildRequest): Promise<BuildResult> {
  const started = Date.now();

  // Validate first: a schema failure should never leave half-written output.
  let portfolio: Portfolio;
  try {
    portfolio = parsePortfolio(request.portfolio);
  } catch (error) {
    return {
      ok: false,
      outDir: request.outDir,
      durationMs: Date.now() - started,
      log: '',
      error: error instanceof Error ? error.message : String(error),
    };
  }

  return enqueue(() => runAstroBuild(portfolio, request, started));
}

async function runAstroBuild(
  portfolio: Portfolio,
  request: BuildRequest,
  started: number,
): Promise<BuildResult> {
  const work = await mkdtemp(join(tmpdir(), 'portfolio-build-'));
  const dataPath = join(work, 'portfolio.json');
  const publicDir = join(work, 'public');

  try {
    // Draft markers are an editor hint, not something a visitor should ever
    // read. Stripped here rather than in components so every slot type is
    // covered — the stored data keeps them for the editor.
    await writeFile(
      dataPath,
      JSON.stringify(stripDraftMarkers(portfolio), null, 2),
      'utf8',
    );

    // Template assets first (the games' sticker, the fallback favicon), then the
    // user's on top so their favicon wins.
    await mkdir(publicDir, { recursive: true });
    await copyIfPresent(join(TEMPLATE_DIR, 'public'), publicDir);
    if (request.assetsDir) {
      await copyIfPresent(request.assetsDir, publicDir);
    }

    await mkdir(request.outDir, { recursive: true });

    const { code, log } = await spawnAstro({
      PORTFOLIO_DATA: dataPath,
      PORTFOLIO_PUBLIC_DIR: publicDir,
      PORTFOLIO_OUT_DIR: resolve(request.outDir),
      ...(request.siteUrl ? { PORTFOLIO_SITE_URL: request.siteUrl } : {}),
      ...(request.basePath ? { PORTFOLIO_BASE_PATH: request.basePath } : {}),
    });

    return {
      ok: code === 0,
      outDir: request.outDir,
      durationMs: Date.now() - started,
      log,
      ...(code === 0 ? {} : { error: `astro build exited with code ${code}` }),
    };
  } catch (error) {
    return {
      ok: false,
      outDir: request.outDir,
      durationMs: Date.now() - started,
      log: '',
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

function spawnAstro(env: Record<string, string>): Promise<{ code: number; log: string }> {
  return new Promise((resolvePromise) => {
    const child = spawn('npx', ['astro', 'build'], {
      cwd: TEMPLATE_DIR,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let log = '';
    const collect = (chunk: Buffer) => {
      log += chunk.toString();
      // A runaway build shouldn't be able to exhaust memory through its log.
      if (log.length > 200_000) log = log.slice(-200_000);
    };

    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', (error) => {
      resolvePromise({ code: 1, log: `${log}\n${error.message}` });
    });
    child.on('close', (code) => resolvePromise({ code: code ?? 1, log }));
  });
}

async function copyIfPresent(from: string, to: string): Promise<void> {
  try {
    await stat(from);
  } catch {
    return;
  }
  await cp(from, to, { recursive: true });
}

/**
 * Packages a built site for download. The student gets the actual files, so a
 * finished portfolio is never trapped inside our infrastructure.
 */
export async function zipDirectory(sourceDir: string, zipPath: string): Promise<number> {
  await mkdir(dirname(zipPath), { recursive: true });

  return new Promise((resolvePromise, reject) => {
    const output = createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolvePromise(archive.pointer()));
    archive.on('warning', (error) => {
      // ENOENT here means a file vanished mid-archive; anything else is fatal.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') reject(error);
    });
    archive.on('error', reject);

    archive.pipe(output);
    archive.directory(sourceDir, false);
    void archive.finalize();
  });
}

export { TEMPLATE_DIR };
