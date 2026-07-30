import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, zipDirectory } from './index.js';

const here = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(here, '../../..');

async function loadFixture(name: string): Promise<unknown> {
  return JSON.parse(await readFile(join(REPO, 'fixtures', name, 'portfolio.json'), 'utf8'));
}

test('builds the golden fixture end to end', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'portfolio-test-'));
  t.after(() => rm(out, { recursive: true, force: true }));

  const result = await buildSite({
    portfolio: await loadFixture('claudio'),
    assetsDir: join(REPO, 'fixtures', 'claudio', 'public'),
    outDir: out,
  });

  assert.ok(result.ok, `build failed: ${result.error}\n${result.log}`);

  const home = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(home, /Claudio Canziani/);
  // Theme reached the page as custom properties, not as authored CSS.
  assert.match(home, /--color-accent: #4f46e5/);

  // Every page in the fixture produced a route.
  for (const page of ['about', 'work', 'projects', 'photos', 'games']) {
    const html = await readFile(join(out, page, 'index.html'), 'utf8');
    assert.ok(html.length > 500, `${page} rendered suspiciously small`);
  }

  // User assets were copied in alongside the template's own.
  await readFile(join(out, 'cv.pdf'));
  await readFile(join(out, 'photos', 'photo-01.jpg'));
});

test('the same template builds a different person with a different theme', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'portfolio-test-'));
  t.after(() => rm(out, { recursive: true, force: true }));

  const result = await buildSite({
    portfolio: await loadFixture('minimal'),
    outDir: out,
  });

  assert.ok(result.ok, `build failed: ${result.error}\n${result.log}`);

  const home = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(home, /Amara Okonkwo/);
  assert.doesNotMatch(home, /Claudio/, 'the previous build leaked into this one');
  assert.match(home, /--color-accent: #1f5f4b/);
  // Initials are derived, not stored.
  assert.match(home, />AO</);
});

test('invalid data fails before anything is written', async () => {
  const result = await buildSite({
    portfolio: { version: 1, site: { name: 'X' }, theme: {}, pages: [] },
    outDir: join(tmpdir(), 'should-not-exist-portfolio-test'),
  });

  assert.equal(result.ok, false);
  assert.match(result.error ?? '', /Invalid portfolio data/);
  // Schema rejection means we never even reached the build step.
  assert.equal(result.log, '');
});

test('a built site can be zipped for download', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'portfolio-test-'));
  t.after(() => rm(out, { recursive: true, force: true }));

  const built = await buildSite({ portfolio: await loadFixture('minimal'), outDir: out });
  assert.ok(built.ok);

  const zipPath = join(out, '..', `${Date.now()}-site.zip`);
  t.after(() => rm(zipPath, { force: true }));

  const bytes = await zipDirectory(out, zipPath);
  assert.ok(bytes > 1000, 'zip looks empty');
});

test('in-page anchors render as ids so single-page navigation works', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'portfolio-test-'));
  t.after(() => rm(out, { recursive: true, force: true }));

  // The interviewer produces single-page sites whose hero buttons link to
  // "#experience"; a live run showed those links landing nowhere.
  const portfolio = (await loadFixture('minimal')) as Record<string, any>;
  portfolio.pages[0].slots[0].content.ctas = [{ label: 'Get in touch', href: '#contact' }];
  portfolio.pages[0].slots[2].anchor = 'contact';

  const result = await buildSite({ portfolio, outDir: out });
  assert.ok(result.ok, `build failed: ${result.error}\n${result.log}`);

  const home = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(home, /href="#contact"/, 'the link should survive the build');
  assert.match(home, /id="contact"/, 'the anchor target is missing — the link goes nowhere');
});

test('draft markers never reach the built site, in any slot type', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'portfolio-test-'));
  t.after(() => rm(out, { recursive: true, force: true }));

  // Only hero/prose/card_grid used to strip the marker themselves, so a
  // "[DRAFT] " on a timeline bullet rendered literally on a finished site.
  const portfolio = (await loadFixture('claudio')) as Record<string, any>;
  const about = portfolio.pages.find((p: any) => p.slug === 'about');
  about.slots.find((s: any) => s.type === 'timeline').content.items[0].bullets = [
    '[DRAFT] Something we wrote for them.',
  ];
  about.slots.find((s: any) => s.type === 'now_list').content.items[0].value =
    '[DRAFT] A book title';
  portfolio.pages[0].slots[0].content.headline = '[DRAFT] hey there';

  const result = await buildSite({
    portfolio,
    assetsDir: join(REPO, 'fixtures', 'claudio', 'public'),
    outDir: out,
  });
  assert.ok(result.ok, `build failed: ${result.error}`);

  for (const page of ['index', 'about/index']) {
    const html = await readFile(join(out, `${page}.html`), 'utf8');
    assert.doesNotMatch(html, /\[DRAFT\]/, `the marker leaked into ${page}.html`);
  }

  // The copy itself must survive — only the marker goes.
  const about_html = await readFile(join(out, 'about/index.html'), 'utf8');
  assert.match(about_html, /Something we wrote for them/);
  assert.match(about_html, /A book title/);
});
