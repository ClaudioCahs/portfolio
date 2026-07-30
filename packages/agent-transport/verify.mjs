/**
 * Verifies the built transport, including the two things the pipeline depends
 * on that the raw SDK does not give us: a real object payload, and native PDF
 * reading via the built-in Read tool.
 */
import { runStructuredQuery, isAgentSdkAvailable } from './dist/index.js';
import { resolve } from 'node:path';

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
};

console.log(`claude CLI available: ${await isAgentSdkAvailable()}`);

console.log('\n1. structured result is a real object');
{
  const result = await runStructuredQuery({
    model: 'sonnet',
    system: 'You extract structured data from text. Be literal.',
    prompt: 'Marta Nowak is a civil engineer in Kraków with 4 years of experience.',
    schemaName: 'Person',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        city: { type: 'string' },
        years: { type: 'number' },
      },
      required: ['name', 'city', 'years'],
    },
  });
  check('returns an object', typeof result.data === 'object' && result.data !== null);
  check('fields correct', result.data?.name === 'Marta Nowak' && result.data?.years === 4,
    JSON.stringify(result.data));
  console.log(`       (${result.turns} turns, ${(result.durationMs / 1000).toFixed(1)}s)`);
}

console.log('\n2. reads a real PDF natively via the Read tool');
{
  const repo = resolve(import.meta.dirname, '../..');
  const cv = resolve(repo, 'fixtures/claudio/public/cv.pdf');
  const result = await runStructuredQuery({
    model: 'sonnet',
    system:
      'You read CVs. Use the Read tool to open the file you are given, then extract ' +
      'exactly what it says. Do not guess.',
    prompt: `Read the CV at ${cv} and extract the basics.`,
    schemaName: 'CvBasics',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        employers: { type: 'array', items: { type: 'string' } },
        readable: { type: 'boolean', description: 'false if the file could not be read' },
      },
      required: ['name', 'employers', 'readable'],
    },
    builtinTools: ['Read'],
    cwd: repo,
    maxTurns: 10,
    timeoutMs: 300_000,
  });
  check('PDF was readable', result.data?.readable === true);
  check('extracted the name', typeof result.data?.name === 'string' && result.data.name.length > 2,
    JSON.stringify(result.data)?.slice(0, 200));
  console.log(`       (${result.turns} turns, ${(result.durationMs / 1000).toFixed(1)}s)`);
}

console.log(`\n${failures === 0 ? 'TRANSPORT OK' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
