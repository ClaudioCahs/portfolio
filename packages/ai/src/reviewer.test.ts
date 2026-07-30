import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePortfolio, type Portfolio } from '@portfolio/schema';
import { mechanicalFindings } from './reviewer.js';
import { composePortfolio } from './index.js';

const here = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(here, '../../..');

async function claudio(): Promise<Portfolio> {
  return parsePortfolio(
    JSON.parse(await readFile(join(REPO, 'fixtures/claudio/portfolio.json'), 'utf8')),
  );
}

test('a finished site produces no blockers', async () => {
  const findings = mechanicalFindings(await claudio());
  const blockers = findings.filter((f) => f.severity === 'blocker');
  assert.deepEqual(
    blockers,
    [],
    `unexpected blockers: ${blockers.map((b) => b.message).join('; ')}`,
  );
});

test('draft markers left in copy are reported', async () => {
  const portfolio = await claudio();
  const home = portfolio.pages[0]!;
  const hero = home.slots[0]!;
  assert.equal(hero.type, 'hero');
  if (hero.type === 'hero') hero.content.headline = '[DRAFT] hey there';

  const findings = mechanicalFindings(portfolio);
  assert.ok(
    findings.some((f) => f.category === 'placeholder_content'),
    'the draft marker was not caught',
  );
});

test('placeholder text is a blocker, not a suggestion', async () => {
  const portfolio = await claudio();
  const page = portfolio.pages[1]!;
  const slot = page.slots[0]!;
  if (slot.type === 'prose') slot.content.body = 'Lorem ipsum dolor sit amet.';

  const finding = mechanicalFindings(portfolio).find(
    (f) => f.category === 'placeholder_content' && f.severity === 'blocker',
  );
  assert.ok(finding, 'lorem ipsum should block publishing');
});

test('photos without descriptions are reported as an accessibility gap', async () => {
  const portfolio = await claudio();
  const photos = portfolio.pages.find((p) => p.slug === 'photos')!;
  const gallery = photos.slots.find((s) => s.type === 'photo_gallery')!;
  if (gallery.type === 'photo_gallery') gallery.content.items[0]!.alt = '';

  const finding = mechanicalFindings(portfolio).find((f) => f.category === 'accessibility');
  assert.ok(finding);
  assert.match(finding.message, /screen readers/);
});

test('an unreadable theme blocks publishing', async () => {
  const portfolio = await claudio();
  portfolio.theme.light.text = '#dddddd';

  const finding = mechanicalFindings(portfolio).find(
    (f) => f.category === 'accessibility' && f.severity === 'blocker',
  );
  assert.ok(finding, 'low-contrast body text should be a blocker');
});

test('composePortfolio joins the interview and the theme', async () => {
  const portfolio = await claudio();

  const composed = composePortfolio(
    {
      version: 1,
      status: 'confirmed',
      audience: ['recruiters'],
      purpose: 'Show my work',
      tone: { formality: 'casual', voice: 'first-person', language: 'de' },
      designIntent: {
        vibe: 'clean',
        references: [],
        palettePreference: '',
        typographyPreference: '',
        heroPreference: 'monogram',
        prefersDark: false,
      },
      site: portfolio.site,
      pages: portfolio.pages,
      openQuestions: [],
    },
    portfolio.theme,
  );

  // Interview answers win over theme defaults where they overlap.
  assert.equal(composed.theme.heroVisual, 'monogram');
  assert.equal(composed.site.language, 'de');
  // And the result is a valid build input, not just a plausible object.
  assert.doesNotThrow(() => parsePortfolio(composed));
});
