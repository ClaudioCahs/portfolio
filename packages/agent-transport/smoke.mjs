/**
 * Smoke test — does the Claude Agent SDK work here with Claude Code
 * subscription auth, and can it produce validated structured output?
 *
 * Run before anything else:  node packages/agent-transport/smoke.mjs
 *
 * Mirrors mlw's smoke_test_agent_sdk.py. Three checks, cheapest first, so a
 * failure tells you which layer broke rather than just "it didn't work".
 */
import { query, tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const line = (s) => console.log(s);
let failures = 0;

function report(name, ok, detail = '') {
  line(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

// mlw hit this: a leftover placeholder key makes the claude subprocess prefer
// it over OAuth and fail with "Invalid API key".
const key = process.env.ANTHROPIC_API_KEY ?? '';
if (key && (key.endsWith('...') || key.trim() === '')) {
  line(`[smoke] stripping placeholder ANTHROPIC_API_KEY`);
  delete process.env.ANTHROPIC_API_KEY;
}
line(`[smoke] ANTHROPIC_API_KEY present: ${process.env.ANTHROPIC_API_KEY ? 'yes' : 'no'}`);

// ---------------------------------------------------------------------------
line('\n1. plain query (auth check)');
// ---------------------------------------------------------------------------
{
  const stderr = [];
  let text = '';
  try {
    for await (const message of query({
      prompt: 'Reply with exactly the word: PONG',
      options: {
        model: 'sonnet',
        settingSources: [],
        permissionMode: 'bypassPermissions',
        allowedTools: [],
        stderr: (d) => stderr.push(d),
      },
    })) {
      if (message.type === 'assistant') {
        for (const block of message.message.content ?? []) {
          if (block.type === 'text') text += block.text;
        }
      }
    }
    report('auth works', /PONG/i.test(text), text.trim().slice(0, 60));
  } catch (error) {
    report('auth works', false, String(error));
    if (stderr.length) line(`    stderr: ${stderr.join('').slice(-500)}`);
  }
}

// ---------------------------------------------------------------------------
line('\n2. structured output via an in-process MCP tool');
// ---------------------------------------------------------------------------
{
  const captured = {};
  // Deliberately minimal tool shape — mlw found the MCP layer chokes on full
  // JSON Schema with $defs/$ref. The real schema goes in the prompt as text.
  const submit = tool(
    'submit_result',
    'Submit the final result as a JSON object matching the schema in the system prompt.',
    { result: z.unknown() },
    async (args) => {
      captured.data = args.result;
      return { content: [{ type: 'text', text: 'received' }] };
    },
  );

  const server = createSdkMcpServer({ name: 'portfolio_output', version: '1.0.0', tools: [submit] });

  const schema = {
    type: 'object',
    properties: {
      name: { type: 'string' },
      languages: { type: 'array', items: { type: 'string' } },
      yearsExperience: { type: 'number' },
    },
    required: ['name', 'languages', 'yearsExperience'],
  };

  const system =
    'You extract structured data.\n\n## Output schema\n\n' +
    'You MUST end by calling `submit_result` exactly once, passing a single argument ' +
    '`result` whose value is a JSON object matching this JSON Schema:\n\n```json\n' +
    JSON.stringify(schema, null, 2) +
    '\n```\n\nAll required fields must be present. Do not call it more than once.';

  const stderr = [];
  try {
    for await (const message of query({
      prompt: 'Ana Silva has written Python and Go for six years. Extract her details.',
      options: {
        model: 'sonnet',
        systemPrompt: system,
        mcpServers: { portfolio_output: server },
        allowedTools: ['mcp__portfolio_output__submit_result'],
        settingSources: [],
        permissionMode: 'bypassPermissions',
        maxTurns: 8,
        stderr: (d) => stderr.push(d),
      },
    })) {
      if (captured.data !== undefined) break;
    }
    report('tool was called', captured.data !== undefined);
    if (captured.data !== undefined) {
      const Result = z.object({
        name: z.string(),
        languages: z.array(z.string()),
        yearsExperience: z.number(),
      });
      const parsed = Result.safeParse(captured.data);
      report('payload validates', parsed.success, JSON.stringify(captured.data).slice(0, 120));
    }
  } catch (error) {
    report('tool was called', false, String(error));
    if (stderr.length) line(`    stderr: ${stderr.join('').slice(-800)}`);
  }
}

// ---------------------------------------------------------------------------
line('\n3. large system prompt (mlw hit a CLI-arg length limit here)');
// ---------------------------------------------------------------------------
{
  const big = 'You are a test agent.\n' + 'Context line with "quotes" and $pecial chars.\n'.repeat(400);
  const stderr = [];
  let text = '';
  try {
    for await (const message of query({
      prompt: 'Reply with exactly: BIGOK',
      options: {
        model: 'sonnet',
        systemPrompt: big,
        settingSources: [],
        permissionMode: 'bypassPermissions',
        allowedTools: [],
        stderr: (d) => stderr.push(d),
      },
    })) {
      if (message.type === 'assistant') {
        for (const block of message.message.content ?? []) {
          if (block.type === 'text') text += block.text;
        }
      }
    }
    report(`${big.length.toLocaleString()}-char system prompt survives`, /BIGOK/i.test(text), text.trim().slice(0, 40));
  } catch (error) {
    report('large system prompt survives', false, String(error));
    if (stderr.length) line(`    stderr: ${stderr.join('').slice(-500)}`);
  }
}

line(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
