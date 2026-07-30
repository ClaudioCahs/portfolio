import Anthropic from '@anthropic-ai/sdk';
import {
  runStructuredQuery,
  isAgentSdkAvailable,
  stripPlaceholderApiKey,
  type ModelTier,
} from '@portfolio/agent-transport';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { z } from 'zod';

/**
 * One place where every model choice, transport decision, retry rule and
 * schema-repair loop lives. The stages above this file describe *what* they
 * want; none of them talk to a transport directly.
 *
 * Two transports, same contract:
 *
 *   'agent-sdk'  spawns the `claude` CLI through the Claude Agent SDK and uses
 *                your Claude Code subscription. No API key, no per-token bill.
 *                Structured output comes from an in-process MCP tool plus the
 *                schema embedded in the prompt, validated here.
 *
 *   'api'        the Messages API with a forced tool call. Needs credits, but
 *                it is the only option that serves more than one user.
 *
 * The default picks itself: agent-sdk when there is no API key, api when there
 * is. Override with PORTFOLIO_AI_TRANSPORT.
 */

export type Transport = 'agent-sdk' | 'api';

export const MODELS = {
  extractor: process.env.PORTFOLIO_MODEL_EXTRACTOR ?? 'claude-sonnet-5',
  interviewer: process.env.PORTFOLIO_MODEL_INTERVIEWER ?? 'claude-opus-5',
  themer: process.env.PORTFOLIO_MODEL_THEMER ?? 'claude-sonnet-5',
  reviewer: process.env.PORTFOLIO_MODEL_REVIEWER ?? 'claude-sonnet-5',
  // Revisions are judgement calls on someone's own words — same tier as the interview.
  reviser: process.env.PORTFOLIO_MODEL_REVISER ?? 'claude-opus-5',
  writer: process.env.PORTFOLIO_MODEL_WRITER ?? 'claude-sonnet-5',
} as const;

/**
 * Claude Code's --model flag takes tier aliases, not API ids: passing
 * `claude-sonnet-5` to the CLI does not do what you would hope.
 */
export function modelTier(apiModelId: string): ModelTier {
  if (apiModelId.includes('opus') || apiModelId.includes('fable')) return 'opus';
  if (apiModelId.includes('haiku')) return 'haiku';
  return 'sonnet';
}

let transportOverride: Transport | null = null;

/** Test hook — forces a transport regardless of environment. */
export function setTransport(transport: Transport | null): void {
  transportOverride = transport;
}

export function activeTransport(): Transport {
  if (transportOverride) return transportOverride;

  const configured = process.env.PORTFOLIO_AI_TRANSPORT;
  if (configured === 'agent-sdk' || configured === 'api') return configured;

  stripPlaceholderApiKey();
  return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN
    ? 'api'
    : 'agent-sdk';
}

let cached: Anthropic | null = null;

export function getClient(): Anthropic {
  if (!cached) cached = new Anthropic();
  return cached;
}

export class MissingCredentialsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MissingCredentialsError';
  }
}

/**
 * Checks the active transport can actually run, with an error that says what to
 * do rather than only what went wrong.
 */
export async function assertCredentials(): Promise<void> {
  if (activeTransport() === 'api') {
    stripPlaceholderApiKey();
    if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
      throw new MissingCredentialsError(
        'No Anthropic API key found. Either set ANTHROPIC_API_KEY in .env, or set ' +
          'PORTFOLIO_AI_TRANSPORT=agent-sdk to use your Claude Code subscription.',
      );
    }
    return;
  }

  if (!(await isAgentSdkAvailable())) {
    throw new MissingCredentialsError(
      'The `claude` CLI was not found. Install Claude Code and run `claude` once to ' +
        'log in, or set ANTHROPIC_API_KEY to use the API instead.',
    );
  }
}

export function toolSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const json = zodToJsonSchema(schema, {
    $refStrategy: 'none',
    target: 'jsonSchema7',
  }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export function toolCalls(message: Anthropic.Message): ToolCall[] {
  return message.content
    .filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use')
    .map((block) => ({ id: block.id, name: block.name, input: block.input }));
}

export function textOf(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
    .trim();
}

export class AiValidationError extends Error {
  constructor(
    message: string,
    readonly issues: string[],
  ) {
    super(message);
    this.name = 'AiValidationError';
  }
}

export interface StructuredCallOptions<S extends z.ZodTypeAny> {
  model: string;
  system: string;
  /** Used by the API transport, which speaks in message arrays. */
  messages: Anthropic.MessageParam[];
  /**
   * Used by the agent transport, which speaks in a single prompt. Defaults to
   * the text of the last user message.
   */
  prompt?: string;
  toolName: string;
  toolDescription: string;
  schema: S;
  maxTokens?: number;
  maxAttempts?: number;
  extraValidate?: (value: z.infer<S>) => string[];
  /** Built-in Claude Code tools the agent may use, e.g. ['Read'] for files. */
  builtinTools?: string[];
  /** Scopes what the agent's file tools can reach. */
  cwd?: string;
  timeoutMs?: number;
}

/**
 * Runs a request that must end in one structured result, validates it, and on
 * failure re-asks with the validation errors as feedback.
 *
 * The trust model is identical on both transports: the model's output is a
 * proposal, the schema is the authority, and a rejected proposal becomes
 * feedback rather than an exception the caller has to handle.
 */
export async function callWithSchema<S extends z.ZodTypeAny>(
  options: StructuredCallOptions<S>,
): Promise<z.infer<S>> {
  return activeTransport() === 'agent-sdk'
    ? callViaAgentSdk(options)
    : callViaApi(options);
}

// ---------------------------------------------------------------------------
// Agent SDK transport
// ---------------------------------------------------------------------------

function lastUserText(messages: Anthropic.MessageParam[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (!message || message.role !== 'user') continue;
    if (typeof message.content === 'string') return message.content;
    return message.content
      .filter((block): block is Anthropic.TextBlockParam => block.type === 'text')
      .map((block) => block.text)
      .join('\n\n');
  }
  return '';
}

async function callViaAgentSdk<S extends z.ZodTypeAny>({
  model,
  system,
  messages,
  prompt,
  toolName,
  schema,
  maxAttempts = 3,
  extraValidate,
  builtinTools,
  cwd,
  timeoutMs,
}: StructuredCallOptions<S>): Promise<z.infer<S>> {
  const basePrompt = prompt ?? lastUserText(messages);
  let attemptPrompt = basePrompt;
  let lastIssues: string[] = [];

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await runStructuredQuery({
      model: modelTier(model),
      system,
      prompt: attemptPrompt,
      schema: toolSchema(schema),
      schemaName: toolName,
      ...(builtinTools ? { builtinTools } : {}),
      ...(cwd ? { cwd } : {}),
      ...(timeoutMs ? { timeoutMs } : {}),
    });

    const parsed = schema.safeParse(result.data);
    if (parsed.success) {
      const extra = extraValidate?.(parsed.data) ?? [];
      if (extra.length === 0) return parsed.data;
      lastIssues = extra;
    } else {
      lastIssues = parsed.error.issues.map(
        (i) => `${i.path.join('.') || '(root)'}: ${i.message}`,
      );
    }

    // There is no tool_result channel here, so the correction rides in the
    // next prompt instead.
    attemptPrompt =
      `${basePrompt}\n\n---\n\nYour previous answer was rejected:\n` +
      `${lastIssues.map((i) => `- ${i}`).join('\n')}\n\n` +
      `Produce the result again with those problems fixed.`;
  }

  throw new AiValidationError(
    `${toolName} did not produce valid output after ${maxAttempts} attempts.`,
    lastIssues,
  );
}

// ---------------------------------------------------------------------------
// Messages API transport
// ---------------------------------------------------------------------------

async function callViaApi<S extends z.ZodTypeAny>({
  model,
  system,
  messages,
  toolName,
  toolDescription,
  schema,
  maxTokens = 16000,
  maxAttempts = 3,
  extraValidate,
}: StructuredCallOptions<S>): Promise<z.infer<S>> {
  const client = getClient();
  const conversation: Anthropic.MessageParam[] = [...messages];
  let lastIssues: string[] = [];

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const response = await client.messages.create({
      model,
      max_tokens: maxTokens,
      system,
      tools: [
        {
          name: toolName,
          description: toolDescription,
          input_schema: toolSchema(schema) as Anthropic.Tool['input_schema'],
        },
      ],
      tool_choice: { type: 'tool', name: toolName },
      messages: conversation,
    });

    const call = toolCalls(response).find((c) => c.name === toolName);

    if (!call) {
      lastIssues = [`the model returned no ${toolName} call`];
      conversation.push(
        { role: 'assistant', content: response.content },
        { role: 'user', content: `You must call the ${toolName} tool. Try again.` },
      );
      continue;
    }

    const parsed = schema.safeParse(call.input);
    if (parsed.success) {
      const extra = extraValidate?.(parsed.data) ?? [];
      if (extra.length === 0) return parsed.data;
      lastIssues = extra;
    } else {
      lastIssues = parsed.error.issues.map(
        (i) => `${i.path.join('.') || '(root)'}: ${i.message}`,
      );
    }

    conversation.push(
      { role: 'assistant', content: response.content },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: call.id,
            is_error: true,
            content:
              `That input was rejected:\n${lastIssues.map((i) => `- ${i}`).join('\n')}\n\n` +
              `Call ${toolName} again with those problems fixed.`,
          },
        ],
      },
    );
  }

  throw new AiValidationError(
    `${toolName} did not produce valid output after ${maxAttempts} attempts.`,
    lastIssues,
  );
}
