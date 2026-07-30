import { z } from 'zod';
import { Page, SiteConfig } from './site.js';

/**
 * The interview replaces Claude Code's `AskUserQuestion` tool. The model emits a
 * batch of questions as data; the web app renders them as a card-based form and
 * posts the answers back as a tool result. Same four-phase structure as the
 * original portfolio-interviewer, different transport.
 */

export const QuestionKind = z.enum(['single', 'multi', 'text', 'long_text']);
export type QuestionKind = z.infer<typeof QuestionKind>;

export const QuestionOption = z.object({
  value: z.string().min(1),
  label: z.string().min(1),
  /** One line explaining what picking this actually means for their site. */
  description: z.string().default(''),
});
export type QuestionOption = z.infer<typeof QuestionOption>;

export const Question = z.object({
  id: z.string().min(1),
  /** One sentence, plain language, no jargon. */
  text: z.string().min(1),
  /** Optional example or clarification shown under the question. */
  help: z.string().default(''),
  kind: QuestionKind,
  required: z.boolean().default(false),
  options: z.array(QuestionOption).default([]),
  placeholder: z.string().default(''),
});
export type Question = z.infer<typeof Question>;

export const INTERVIEW_PHASES = ['foundation', 'content', 'design', 'structure'] as const;
export const InterviewPhase = z.enum(INTERVIEW_PHASES);
export type InterviewPhase = z.infer<typeof InterviewPhase>;

export const PHASE_LABELS: Record<InterviewPhase, string> = {
  foundation: 'The basics',
  content: 'Your story',
  design: 'The look',
  structure: 'Putting it together',
};

export const QuestionBatch = z.object({
  phase: InterviewPhase,
  /** Shown above the batch, e.g. "Let's start with who this site is for." */
  intro: z.string().default(''),
  questions: z.array(Question).min(1).max(8),
});
export type QuestionBatch = z.infer<typeof QuestionBatch>;

/** One answer per question id. `values` covers both single and multi select. */
export const Answer = z.object({
  questionId: z.string(),
  values: z.array(z.string()).default([]),
  text: z.string().default(''),
  skipped: z.boolean().default(false),
});
export type Answer = z.infer<typeof Answer>;

export const InterviewTurn = z.object({
  index: z.number().int().nonnegative(),
  batch: QuestionBatch,
  answers: z.array(Answer).default([]),
  answeredAt: z.string().nullable().default(null),
});
export type InterviewTurn = z.infer<typeof InterviewTurn>;

// ---------------------------------------------------------------------------
// Spec — the interview's final output
// ---------------------------------------------------------------------------

export const DesignIntent = z.object({
  /** Short phrase in the student's own words, e.g. "playful but not childish". */
  vibe: z.string().default(''),
  references: z
    .array(z.object({ url: z.string(), whatWeLike: z.string().default('') }))
    .default([]),
  palettePreference: z.string().default(''),
  typographyPreference: z.string().default(''),
  /** Whether they want a photo, an abstract mark, or nothing in the hero. */
  heroPreference: z.enum(['abstract_shape', 'monogram', 'photo', 'none']).default('abstract_shape'),
  prefersDark: z.boolean().default(false),
});
export type DesignIntent = z.infer<typeof DesignIntent>;

export const Spec = z.object({
  version: z.literal(1).default(1),
  status: z.enum(['draft', 'confirmed']).default('draft'),
  audience: z.array(z.string()).default([]),
  purpose: z.string().default(''),
  tone: z
    .object({
      formality: z.enum(['formal', 'semi-formal', 'casual']).default('semi-formal'),
      voice: z.enum(['first-person', 'third-person']).default('first-person'),
      language: z.string().default('en'),
    })
    .default({ formality: 'semi-formal', voice: 'first-person', language: 'en' }),
  designIntent: DesignIntent,
  site: SiteConfig,
  pages: z.array(Page).min(1),
  /** Anything still unknown after the interview. Shown to the user, never faked. */
  openQuestions: z.array(z.string()).default([]),
});
export type Spec = z.infer<typeof Spec>;
