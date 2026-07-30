/**
 * Probe: what exactly does the MCP layer hand back for the `result` argument,
 * under different zod shapes? The smoke test showed a JSON *string* where an
 * object was expected, and the transport needs to be right about this.
 */
import { query, tool, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const SHAPES = {
  'z.unknown()': { result: z.unknown() },
  'z.record(string, unknown)': { result: z.record(z.string(), z.unknown()) },
  'z.looseObject({})': { result: z.looseObject({}) },
};

const schemaText = JSON.stringify(
  {
    type: 'object',
    properties: { name: { type: 'string' }, count: { type: 'number' } },
    required: ['name', 'count'],
  },
  null,
  2,
);

for (const [label, shape] of Object.entries(SHAPES)) {
  const captured = {};
  const submit = tool(
    'submit_result',
    'Submit the final result.',
    shape,
    async (args) => {
      captured.raw = args.result;
      return { content: [{ type: 'text', text: 'received' }] };
    },
  );

  const server = createSdkMcpServer({ name: 'probe', version: '1.0.0', tools: [submit] });

  try {
    for await (const _ of query({
      prompt: 'The item is called "widget" and there are 3 of them.',
      options: {
        model: 'sonnet',
        systemPrompt:
          'Call `submit_result` exactly once with a `result` object matching:\n\n```json\n' +
          schemaText +
          '\n```',
        mcpServers: { probe: server },
        allowedTools: ['mcp__probe__submit_result'],
        settingSources: [],
        permissionMode: 'bypassPermissions',
        maxTurns: 6,
      },
    })) {
      if (captured.raw !== undefined) break;
    }
  } catch (error) {
    console.log(`${label}: THREW ${String(error).slice(0, 160)}`);
    continue;
  }

  const t = typeof captured.raw;
  console.log(
    `${label.padEnd(26)} typeof=${t.padEnd(8)} value=${JSON.stringify(captured.raw)?.slice(0, 90)}`,
  );
}
