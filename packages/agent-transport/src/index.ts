import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

/**
 * Structured Claude calls through the Claude Agent SDK, using Claude Code's
 * subscription auth instead of an API key.
 *
 * The Agent SDK spawns the `claude` CLI, which authenticates with the OAuth
 * login from `claude` — so a Pro/Max subscription powers the pipeline and no
 * ANTHROPIC_API_KEY is needed.
 *
 * There is no `output_config.format` on this path, so structured output uses
 * the pattern proven in the mlw project: expose one in-process MCP tool with a
 * deliberately loose argument shape, put the *real* JSON Schema in the system
 * prompt as text, and validate on our side. The caller owns validation — this
 * module returns `unknown` and never imports the project's schemas, which is
 * also what keeps its zod 4 (required by the SDK) away from the zod 3 the rest
 * of the repo uses.
 */

const SERVER_NAME = 'portfolio_output';
const TOOL_NAME = 'submit_result';
export const SUBMIT_TOOL_FQN = `mcp__${SERVER_NAME}__${TOOL_NAME}`;

/**
 * Claude Code's --model flag takes short aliases, not full API ids. Passing
 * `claude-sonnet-5` here is silently unhelpful, so callers give us a tier.
 */
export type ModelTier = 'opus' | 'sonnet' | 'haiku';

export interface StructuredQueryRequest {
  model: ModelTier;
  system: string;
  prompt: string;
  /** JSON Schema for the expected result. Embedded in the prompt as text. */
  schema: unknown;
  /** Used in the instructions so the model knows what it's building. */
  schemaName: string;
  /** Built-in Claude Code tools to allow, e.g. ['Read'] for PDF input. */
  builtinTools?: string[];
  /** Working directory for the subprocess — scopes what Read can reach. */
  cwd?: string;
  maxTurns?: number;
  timeoutMs?: number;
}

export interface StructuredQueryResult {
  data: unknown;
  stderr: string;
  turns: number;
  durationMs: number;
}

export class AgentTransportError extends Error {
  constructor(
    message: string,
    readonly stderr: string = '',
  ) {
    super(message);
    this.name = 'AgentTransportError';
  }
}

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

/**
 * A leftover placeholder ANTHROPIC_API_KEY makes the `claude` subprocess prefer
 * it over the OAuth login and fail with "Invalid API key". mlw hit this; strip
 * obvious placeholders rather than letting it surface as a confusing auth error.
 */
export function stripPlaceholderApiKey(): void {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return;
  const trimmed = key.trim();
  if (trimmed === '' || trimmed.endsWith('...') || trimmed === 'sk-ant-...') {
    delete process.env.ANTHROPIC_API_KEY;
  }
}

/** True when the `claude` CLI is on PATH and can report a version. */
export async function isAgentSdkAvailable(): Promise<boolean> {
  const { spawn } = await import('node:child_process');
  return new Promise((resolve) => {
    const child = spawn('claude', ['--version'], { stdio: 'ignore' });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });
}

// ---------------------------------------------------------------------------
// Concurrency
// ---------------------------------------------------------------------------

/**
 * Every call spawns a `claude` subprocess and draws on subscription rate
 * limits rather than API limits, which are tighter and shared with the user's
 * own Claude Code usage. Bounded so a burst of web requests degrades into a
 * queue instead of a wall of rate-limit errors.
 */
const MAX_CONCURRENT = Number(process.env.PORTFOLIO_AGENT_CONCURRENCY ?? 3);

let active = 0;
const waiting: (() => void)[] = [];

async function acquire(): Promise<() => void> {
  if (active >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  active += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    active -= 1;
    waiting.shift()?.();
  };
}

// ---------------------------------------------------------------------------
// The call
// ---------------------------------------------------------------------------

function buildSystemPrompt(request: StructuredQueryRequest): string {
  return (
    `${request.system}\n\n` +
    `## Output schema\n\n` +
    `You MUST end your response by calling the \`${TOOL_NAME}\` tool exactly once. ` +
    `Pass a single argument named \`result\` whose value is a JSON object matching ` +
    `this JSON Schema for \`${request.schemaName}\`:\n\n` +
    '```json\n' +
    `${JSON.stringify(request.schema, null, 2)}\n` +
    '```\n\n' +
    `Every required field must be present and every type must match. Pass \`result\` ` +
    `as a JSON object, not as a string containing JSON. Do not call \`${TOOL_NAME}\` ` +
    `more than once, and do not ask the user any questions — there is nobody to answer.`
  );
}

export async function runStructuredQuery(
  request: StructuredQueryRequest,
): Promise<StructuredQueryResult> {
  stripPlaceholderApiKey();

  const release = await acquire();
  const started = Date.now();
  const stderrChunks: string[] = [];
  const captured: { data?: unknown } = {};
  let turns = 0;

  const submit = tool(
    TOOL_NAME,
    `Submit the final ${request.schemaName}. The 'result' argument must be a JSON ` +
      `object matching the schema in the system prompt.`,
    // Typed as an object rather than z.unknown(): with `unknown` the model has
    // no shape to aim at and reliably sends a *stringified* JSON blob instead
    // of an object. Verified empirically — see probe.mjs.
    { result: z.record(z.string(), z.unknown()) },
    async (args: { result: unknown }) => {
      captured.data = args.result;
      return { content: [{ type: 'text' as const, text: `${request.schemaName} received.` }] };
    },
  );

  const server = createSdkMcpServer({
    name: SERVER_NAME,
    version: '1.0.0',
    tools: [submit],
  });

  const abort = new AbortController();
  const timeoutMs = request.timeoutMs ?? 240_000;
  const timer = setTimeout(() => abort.abort(), timeoutMs);

  try {
    const stream = query({
      prompt: request.prompt,
      options: {
        model: request.model,
        systemPrompt: buildSystemPrompt(request),
        mcpServers: { [SERVER_NAME]: server },
        allowedTools: [SUBMIT_TOOL_FQN, ...(request.builtinTools ?? [])],
        // Without this the agent inherits the user's ~/.claude settings and any
        // project CLAUDE.md, which makes behaviour depend on whose machine it
        // runs on — not something a build pipeline should tolerate.
        settingSources: [],
        permissionMode: 'bypassPermissions',
        maxTurns: request.maxTurns ?? 12,
        ...(request.cwd ? { cwd: request.cwd } : {}),
        abortController: abort,
        stderr: (data: string) => {
          stderrChunks.push(data);
          if (stderrChunks.length > 500) stderrChunks.shift();
        },
      },
    });

    for await (const message of stream) {
      if (message.type === 'assistant') turns += 1;
      // Stop as soon as we have the payload; letting the agent keep talking
      // afterwards only burns subscription quota.
      if (captured.data !== undefined) break;
    }
  } catch (error) {
    const stderr = stderrChunks.join('');
    if (abort.signal.aborted) {
      throw new AgentTransportError(
        `The assistant did not finish within ${Math.round(timeoutMs / 1000)}s.`,
        stderr,
      );
    }
    throw new AgentTransportError(
      `Claude Agent SDK call failed: ${error instanceof Error ? error.message : String(error)}`,
      stderr,
    );
  } finally {
    clearTimeout(timer);
    release();
  }

  const stderr = stderrChunks.join('');

  if (captured.data === undefined) {
    throw new AgentTransportError(
      `The assistant never called ${TOOL_NAME} for ${request.schemaName}. It may have ` +
        `run out of turns or replied in prose instead.`,
      stderr,
    );
  }

  return {
    // Belt and braces: the schema shape above makes an object overwhelmingly
    // likely, but a stringified payload should degrade to a parse, not a crash.
    data: coerceObject(captured.data),
    stderr,
    turns,
    durationMs: Date.now() - started,
  };
}

function coerceObject(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
