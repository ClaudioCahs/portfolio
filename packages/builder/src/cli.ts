#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildSite, zipDirectory } from './index.js';

/**
 * Headless build, for CI and for checking a change against the fixtures without
 * booting the web app:
 *
 *   portfolio-build --data fixtures/claudio --out .out/claudio [--zip site.zip]
 *
 * `--data` accepts either a portfolio.json or a directory containing one
 * alongside a `public/` folder of that person's assets.
 */
function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key?.startsWith('--')) {
      const value = argv[i + 1];
      if (value && !value.startsWith('--')) {
        args[key.slice(2)] = value;
        i += 1;
      } else {
        args[key.slice(2)] = 'true';
      }
    }
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (!args.data || !args.out) {
    console.error('usage: portfolio-build --data <dir|file> --out <dir> [--zip <file>] [--site-url <url>]');
    process.exit(2);
  }

  const dataArg = resolve(args.data);
  const isDirectory = !dataArg.endsWith('.json');
  const dataPath = isDirectory ? join(dataArg, 'portfolio.json') : dataArg;
  const assetsDir = isDirectory ? join(dataArg, 'public') : undefined;

  const portfolio = JSON.parse(await readFile(dataPath, 'utf8'));

  const result = await buildSite({
    portfolio,
    ...(assetsDir ? { assetsDir } : {}),
    outDir: resolve(args.out),
    ...(args['site-url'] ? { siteUrl: args['site-url'] } : {}),
  });

  if (!result.ok) {
    console.error(`✗ build failed after ${result.durationMs}ms`);
    if (result.error) console.error(result.error);
    if (result.log) console.error(result.log);
    process.exit(1);
  }

  console.log(`✓ built ${dataPath} → ${result.outDir} in ${result.durationMs}ms`);

  if (args.zip) {
    const bytes = await zipDirectory(result.outDir, resolve(args.zip));
    console.log(`✓ zipped → ${args.zip} (${Math.round(bytes / 1024)} KB)`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
