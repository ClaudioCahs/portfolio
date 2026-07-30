/**
 * End-to-end run of the whole pipeline on the Claude Code transport, against a
 * real CV, with no API key.
 *
 *   node scripts/pipeline-e2e.mjs [--out .out/e2e]
 *
 * Answers the interview automatically by picking the first option of every
 * question, which is enough to exercise the loop and produce a real site. The
 * point is to prove the stages work and hand back artifacts a human can read,
 * not to simulate good taste.
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(REPO, process.argv.includes('--out')
  ? process.argv[process.argv.indexOf('--out') + 1]
  : '.out/e2e');

process.env.PORTFOLIO_AI_TRANSPORT = 'agent-sdk';

const {
  extractBrief,
  startInterview,
  advanceInterview,
  recordAnswers,
  generateTheme,
  reviewPortfolio,
  composePortfolio,
  activeTransport,
  assertCredentials,
} = await import('../packages/ai/dist/index.js');
const { buildSite } = await import('../packages/builder/dist/index.js');

const t0 = Date.now();
const stamp = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
const step = (msg) => console.log(`\n[${stamp()}] ${msg}`);

await mkdir(OUT, { recursive: true });

console.log(`transport: ${activeTransport()}`);
await assertCredentials();
console.log('credentials: ok');

// ---------------------------------------------------------------------------
step('1/5  Extracting the CV');
// ---------------------------------------------------------------------------
const cvPath = join(REPO, 'fixtures/claudio/public/cv.pdf');
const brief = await extractBrief({
  data: await readFile(cvPath),
  mimeType: 'application/pdf',
  filename: 'cv.pdf',
  filePath: cvPath,
});
await writeFile(join(OUT, 'brief.json'), JSON.stringify(brief, null, 2));
console.log(
  `      name="${brief.person.name}"  roles=${brief.experience.length}  ` +
  `degrees=${brief.education.length}  skills=${brief.skills.length}  ` +
  `languages=${brief.languages.length}  status=${brief.status}`,
);
if (brief.notes.length) console.log(`      notes: ${brief.notes.length}`);

// ---------------------------------------------------------------------------
step('2/5  Running the interview');
// ---------------------------------------------------------------------------
let state = startInterview(brief, 'They uploaded 15 photos.');
let spec = null;
let batches = 0;

while (!spec) {
  const stepResult = await advanceInterview(state);

  if (stepResult.kind === 'spec') {
    spec = stepResult.spec;
    state = stepResult.state;
    break;
  }

  batches += 1;
  const { batch } = stepResult;
  console.log(
    `      batch ${batches} [${batch.phase}] ${batch.questions.length} questions` +
    ` — "${batch.questions[0]?.text.slice(0, 64)}…"`,
  );

  // Answer by taking the first option, or a short sentence for free text.
  const answers = batch.questions.map((q) => ({
    questionId: q.id,
    values: q.options.length > 0 ? [q.options[0].value] : [],
    text: q.options.length === 0 && q.kind !== 'single' && q.kind !== 'multi'
      ? 'Testing the pipeline; use whatever the CV already says.'
      : '',
    skipped: false,
  }));

  state = recordAnswers(stepResult.state, answers);

  if (batches > 8) throw new Error('interview did not converge after 8 batches');
}

await writeFile(join(OUT, 'spec.json'), JSON.stringify(spec, null, 2));
console.log(
  `      spec: ${spec.pages.length} pages ` +
  `(${spec.pages.map((p) => `${p.title}:${p.slots.length}`).join(', ')})  ` +
  `vibe="${spec.designIntent.vibe}"`,
);

// ---------------------------------------------------------------------------
step('3/5  Generating the theme');
// ---------------------------------------------------------------------------
const theme = await generateTheme({ intent: spec.designIntent, context: spec.purpose });
await writeFile(join(OUT, 'theme.json'), JSON.stringify(theme, null, 2));
console.log(
  `      "${theme.name}"  accent=${theme.light.accent}  fonts=${theme.fonts.sans}` +
  `/${theme.fonts.display ?? theme.fonts.sans}  ${theme.density}/${theme.radius}` +
  `  dark=${theme.dark ? 'yes' : 'no'}`,
);

// ---------------------------------------------------------------------------
step('4/5  Building the site');
// ---------------------------------------------------------------------------
const portfolio = composePortfolio(spec, theme);
await writeFile(join(OUT, 'portfolio.json'), JSON.stringify(portfolio, null, 2));

const build = await buildSite({
  portfolio,
  assetsDir: join(REPO, 'fixtures/claudio/public'),
  outDir: join(OUT, 'site'),
});
console.log(`      build ${build.ok ? 'ok' : 'FAILED'} in ${build.durationMs}ms`);
if (!build.ok) {
  console.error(build.error);
  console.error(build.log.slice(-3000));
  process.exit(1);
}

// ---------------------------------------------------------------------------
step('5/5  Reviewing');
// ---------------------------------------------------------------------------
const review = await reviewPortfolio({ portfolio, build: { ok: build.ok, log: build.log } });
await writeFile(join(OUT, 'review.json'), JSON.stringify(review, null, 2));
console.log(`      "${review.summary}"`);
for (const finding of review.findings.slice(0, 6)) {
  console.log(`      [${finding.severity}] ${finding.message}`);
}

console.log(`\n[${stamp()}] DONE — artifacts in ${OUT}`);
console.log(`         open ${join(OUT, 'site/index.html')}`);
