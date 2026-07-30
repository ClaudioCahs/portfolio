import type Anthropic from '@anthropic-ai/sdk';

import {
  INTERVIEW_PHASES,
  QuestionBatch,
  Spec,
  type Answer,
  type Brief,
  type QuestionBatch as QuestionBatchType,
  type Spec as SpecType,
} from '@portfolio/schema';
import {
  activeTransport,
  callWithSchema,
  getClient,
  MODELS,
  toolCalls,
  toolSchema,
} from './client.js';
import { briefSummary } from './extractor.js';

/**
 * Stage 2 — the interview.
 *
 * The original agent used Claude Code's AskUserQuestion tool, which only exists
 * inside a chat client. Here the model emits a batch of questions as structured
 * data; the web app renders them as a form and sends the answers back.
 *
 * The two transports reach that differently, which is why the state is a
 * discriminated union rather than one shape:
 *
 *   api        a real tool loop. The conversation lives in `messages`, and the
 *              student's answers come back as a tool_result.
 *
 *   agent-sdk  each `claude` invocation is a fresh process with no memory, so
 *              the conversation is replayed as a transcript in the prompt every
 *              turn — the pattern the mlw project settled on. Costs a little
 *              repetition; buys statelessness, which is what a web request
 *              wants anyway.
 *
 * Either way the whole state is JSON the server persists after every turn, so a
 * student can close the tab mid-interview and pick it up next week.
 */

const SYSTEM = `You are the Portfolio Interviewer. You are talking to a student who wants a
personal website and who is probably not a programmer. You decide what their site contains.

WHO YOU ARE TALKING TO
Assume no technical knowledge. They have never heard of a "slot", a "schema", a
"component", or a "build". Never use those words. Ask about their life and their
preferences; you translate that into structure yourself.

HOW TO ASK
- Batch related questions. Every batch should carry 3 to 6 questions that belong
  together. Never ask one question at a time — it is exhausting and makes a short
  task feel long.
- One sentence per question. If it needs two sentences, the second goes in "help".
- Offer concrete options wherever a choice fits, each with a "description" saying
  what picking it actually means for their site. Free text only when the answer
  is genuinely open, like "what did you do in that job".
- Mark a question required only when you truly cannot proceed without it. Students
  bail on forms that won't let them move on.
- Never ask them to choose between technical implementations. Describe outcomes.
- If the CV already answers something, confirm it instead of re-asking.
- Write in the second person, warmly, like a friend helping them out. Not corporate.

THE PHASES
Run four phases, in order, one batch each (occasionally two if a phase genuinely
needs it — never more):

1. "foundation" — who the site is for, what they want it to do, how formal it
   should sound, what language it's in.
2. "content" — the gaps. What they actually did in each role, which projects are
   worth showing, what they want to say about themselves, links they want on it.
   This is where the site stops being a CV, so dig for the human details:
   interests, what they're into right now, what they'd want a stranger to know.
3. "design" — the feel. Give them vivid, non-technical choices ("clean and quiet"
   vs "bold and colourful" vs "looks like a terminal"). Ask for reference sites
   they like and what they like about them. Ask about a photo.
4. "structure" — which sections to include and in what order, whether to show a
   CV download, whether they want the little browser games as a personality
   touch, and anything else they want on there.

WRITING THEIR CONTENT
You write the actual copy for the site from what they told you, in their voice —
matching the tone and formality they asked for. It should read like a person, not
a brochure. No corporate filler: never "results-driven", "passionate about", or
"in today's fast-paced world".

Never invent a fact about their life or work. If a section needs a detail you do
not have, either leave that section out or use what they gave you and list the gap
in openQuestions. Copy you wrote from a real answer is fine; a fact you made up is
not, ever.

Prefix any sentence you drafted that they should review with "[DRAFT] ". Their
editor highlights those so they know what to check.

BUILDING THE PAGES
Return a list of pages. Each page has a slug ("" is the home page), a title used
as the nav label, and an ordered list of sections. Section types available:

- hero          headline + subhead + up to two buttons. The home page opens with this.
- prose         a heading and body text. Blank lines separate paragraphs;
                a line starting with "### " becomes a sub-heading.
                **bold**, *italic* and [text](/link) work inside the body.
- card_grid     a grid of cards. Use "blurb" + "href" for navigation tiles,
                "description" + "tech" for detailed project write-ups.
- timeline      jobs or degrees, most recent first.
- skill_groups  named groups of skills or subjects.
- award_list    awards, collapsed by default so they don't dominate.
- language_list spoken languages with levels (use CEFR like C1 where they gave one).
- photo_gallery photos, but only if they actually uploaded some.
- now_list      "what I'm into right now" — a nice human touch when they gave you material.
- game_embed    a playable browser game (snake, dino, or 2048). Only if they asked.
- contact       a contact section. Their email and links come from the site config.

A typical shape is home / about / work / projects, but follow what they asked for.
Three good pages beat six thin ones.

If you build a single-page site with in-page navigation, give every section an
"anchor" (lowercase, dashes, e.g. "experience") and point the buttons at "#experience".
A link to an anchor you never set lands nowhere.

REMEMBER
When you are uncertain, ask. You are the one stage that is allowed to.`;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface TranscriptTurn {
  phase: string;
  questions: { id: string; text: string }[];
  answers: Answer[];
}

export type InterviewState =
  | {
      kind: 'api';
      messages: Anthropic.MessageParam[];
      pendingToolUseId: string | null;
      turnCount: number;
    }
  | {
      kind: 'agent';
      briefText: string;
      context: string;
      transcript: TranscriptTurn[];
      pending: { batch: QuestionBatchType } | null;
      turnCount: number;
    };

export type InterviewStep =
  | { kind: 'questions'; batch: QuestionBatchType; state: InterviewState }
  | { kind: 'spec'; spec: SpecType; state: InterviewState };

export function startInterview(brief: Brief, extraContext = ''): InterviewState {
  const briefText = briefSummary(brief);

  if (activeTransport() === 'agent-sdk') {
    return {
      kind: 'agent',
      briefText,
      context: extraContext,
      transcript: [],
      pending: null,
      turnCount: 0,
    };
  }

  const intro =
    `Here is what we read from the student's CV. They have already reviewed and ` +
    `corrected it, so treat it as accurate.\n\n${briefText}` +
    (extraContext ? `\n\nAdditional context they provided:\n${extraContext}` : '') +
    `\n\nBegin the interview with the "foundation" phase.`;

  return {
    kind: 'api',
    messages: [{ role: 'user', content: intro }],
    pendingToolUseId: null,
    turnCount: 0,
  };
}

export async function advanceInterview(state: InterviewState): Promise<InterviewStep> {
  return state.kind === 'agent' ? advanceViaAgent(state) : advanceViaApi(state);
}

export function recordAnswers(state: InterviewState, answers: Answer[]): InterviewState {
  return state.kind === 'agent'
    ? recordViaAgent(state, answers)
    : recordViaApi(state, answers);
}

// ---------------------------------------------------------------------------
// Agent SDK: transcript replay
// ---------------------------------------------------------------------------

function renderTranscript(transcript: TranscriptTurn[]): string {
  if (transcript.length === 0) return '(nothing yet — this is the first batch)';

  return transcript
    .map((turn, index) => {
      const lines = turn.questions.map((question) => {
        const answer = turn.answers.find((a) => a.questionId === question.id);
        if (!answer || answer.skipped) return `  Q: ${question.text}\n  A: (skipped)`;
        const value = [...answer.values, answer.text].filter(Boolean).join(' | ');
        return `  Q: ${question.text}\n  A: ${value || '(no answer)'}`;
      });
      return `Batch ${index + 1} — phase "${turn.phase}":\n${lines.join('\n')}`;
    })
    .join('\n\n');
}

function phasesCovered(transcript: TranscriptTurn[]): string[] {
  return [...new Set(transcript.map((turn) => turn.phase))];
}

async function advanceViaAgent(
  state: Extract<InterviewState, { kind: 'agent' }>,
): Promise<InterviewStep> {
  if (state.pending) {
    throw new Error('The previous questions have not been answered yet.');
  }

  const covered = phasesCovered(state.transcript);
  const remaining = INTERVIEW_PHASES.filter((phase) => !covered.includes(phase));

  const context =
    `Here is what we read from the student's CV. They have already reviewed and ` +
    `corrected it, so treat it as accurate.\n\n${state.briefText}\n\n` +
    (state.context ? `Additional context: ${state.context}\n\n` : '') +
    `## The interview so far\n\n${renderTranscript(state.transcript)}\n\n`;

  // Which phase runs next is decided here, not by the model. That keeps the
  // interview to a predictable four batches — the student sees a progress bar
  // that means something — and guarantees no phase is skipped.
  //
  // Sending only the schema for the turn we're actually on matters: the Spec
  // schema is ~29,000 characters and the QuestionBatch one is ~2,000. Bundling
  // both into every turn would put 27KB of irrelevant JSON Schema in front of
  // the model four times per interview.
  if (remaining.length > 0) {
    const phase = remaining[0]!;
    const batch = await callWithSchema({
      model: MODELS.interviewer,
      system: SYSTEM,
      messages: [],
      prompt:
        `${context}## What to do now\n\nAsk the batch of questions for the ` +
        `"${phase}" phase. Do not repeat anything they have already answered.`,
      toolName: 'ask_questions',
      toolDescription: 'Submit the next batch of questions for the student.',
      schema: QuestionBatch,
      timeoutMs: 300_000,
      extraValidate: (value) =>
        value.phase === phase
          ? []
          : [`phase must be "${phase}" on this turn, not "${value.phase}"`],
    });

    return {
      kind: 'questions',
      batch,
      state: { ...state, pending: { batch }, turnCount: state.turnCount + 1 },
    };
  }

  const spec = await callWithSchema({
    model: MODELS.interviewer,
    system: SYSTEM,
    messages: [],
    prompt:
      `${context}## What to do now\n\nAll four phases are done. Produce the complete ` +
      `plan for the site now, including every page and all of its written content.`,
    toolName: 'submit_spec',
    toolDescription: 'Submit the finished plan for the site.',
    schema: Spec,
    // Writing every page of copy is the longest single call in the pipeline.
    timeoutMs: 600_000,
  });

  return {
    kind: 'spec',
    spec: { ...spec, status: 'confirmed' },
    state: { ...state, pending: null, turnCount: state.turnCount + 1 },
  };
}

function recordViaAgent(
  state: Extract<InterviewState, { kind: 'agent' }>,
  answers: Answer[],
): InterviewState {
  if (!state.pending) {
    throw new Error('There are no outstanding questions to answer.');
  }

  const { batch } = state.pending;

  return {
    ...state,
    transcript: [
      ...state.transcript,
      {
        phase: batch.phase,
        questions: batch.questions.map((question) => ({
          id: question.id,
          text: question.text,
        })),
        answers,
      },
    ],
    pending: null,
  };
}

// ---------------------------------------------------------------------------
// Messages API: a real tool loop
// ---------------------------------------------------------------------------

const askQuestionsTool = (): Anthropic.Tool => ({
  name: 'ask_questions',
  description:
    'Ask the student a batch of related questions. They will answer all of them ' +
    'before you continue. Use this for every phase of the interview.',
  input_schema: toolSchema(QuestionBatch) as Anthropic.Tool['input_schema'],
});

const submitSpecTool = (): Anthropic.Tool => ({
  name: 'submit_spec',
  description:
    'Finish the interview and submit the complete plan for the site, including ' +
    'every page and all of its written content.',
  input_schema: toolSchema(Spec) as Anthropic.Tool['input_schema'],
});

async function advanceViaApi(
  state: Extract<InterviewState, { kind: 'api' }>,
): Promise<InterviewStep> {
  if (state.pendingToolUseId) {
    throw new Error('The previous questions have not been answered yet.');
  }

  const response = await getClient().messages.create({
    model: MODELS.interviewer,
    max_tokens: 16000,
    system: SYSTEM,
    tools: [askQuestionsTool(), submitSpecTool()],
    tool_choice: { type: 'any' },
    messages: state.messages,
  });

  const call = toolCalls(response)[0];
  if (!call) throw new Error('The interviewer did not ask anything or submit a plan.');

  const nextMessages: Anthropic.MessageParam[] = [
    ...state.messages,
    { role: 'assistant', content: response.content },
  ];

  const retry = (toolUseId: string, issues: string[], instruction: string) =>
    advanceViaApi({
      ...state,
      messages: [
        ...nextMessages,
        {
          role: 'user',
          content: [
            {
              type: 'tool_result' as const,
              tool_use_id: toolUseId,
              is_error: true,
              content: `${issues.join('\n')}\n${instruction}`,
            },
          ],
        },
      ],
    });

  if (call.name === 'ask_questions') {
    const parsed = QuestionBatch.safeParse(call.input);
    if (!parsed.success) {
      return retry(
        call.id,
        parsed.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`),
        'Call ask_questions again.',
      );
    }
    return {
      kind: 'questions',
      batch: parsed.data,
      state: {
        kind: 'api',
        messages: nextMessages,
        pendingToolUseId: call.id,
        turnCount: state.turnCount + 1,
      },
    };
  }

  if (call.name === 'submit_spec') {
    const parsed = Spec.safeParse(call.input);
    if (!parsed.success) {
      return retry(
        call.id,
        parsed.error.issues.map((i) => `- ${i.path.join('.') || '(root)'}: ${i.message}`),
        'Call submit_spec again with those fixed.',
      );
    }
    return {
      kind: 'spec',
      spec: { ...parsed.data, status: 'confirmed' },
      state: {
        kind: 'api',
        messages: nextMessages,
        pendingToolUseId: null,
        turnCount: state.turnCount + 1,
      },
    };
  }

  throw new Error(`Unexpected tool call: ${call.name}`);
}

function recordViaApi(
  state: Extract<InterviewState, { kind: 'api' }>,
  answers: Answer[],
): InterviewState {
  if (!state.pendingToolUseId) {
    throw new Error('There are no outstanding questions to answer.');
  }

  const rendered = answers
    .map((answer) => {
      if (answer.skipped) return `${answer.questionId}: (skipped)`;
      const parts = [...answer.values, answer.text].filter(Boolean);
      return `${answer.questionId}: ${parts.join(' | ') || '(no answer)'}`;
    })
    .join('\n');

  return {
    kind: 'api',
    messages: [
      ...state.messages,
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: state.pendingToolUseId,
            content: `The student answered:\n${rendered}`,
          },
        ],
      },
    ],
    pendingToolUseId: null,
    turnCount: state.turnCount,
  };
}
