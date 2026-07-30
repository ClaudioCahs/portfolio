import { z } from 'zod';

/**
 * The reviewer — the fourth pipeline stage that was referenced in the original
 * agent files but never written.
 *
 * It never edits the student's content. It reports, and the student decides.
 */

export const ReviewSeverity = z.enum(['blocker', 'suggestion', 'nitpick']);
export type ReviewSeverity = z.infer<typeof ReviewSeverity>;

export const ReviewCategory = z.enum([
  'placeholder_content',
  'missing_content',
  'accessibility',
  'consistency',
  'tone',
  'seo',
  'build',
]);
export type ReviewCategory = z.infer<typeof ReviewCategory>;

export const ReviewFinding = z.object({
  severity: ReviewSeverity,
  category: ReviewCategory,
  /** Plain language, addressed to the student. No jargon. */
  message: z.string().min(1),
  /** Where it is, e.g. { page: 'about', slotIndex: 2 }. */
  location: z
    .object({
      page: z.string().optional(),
      slotIndex: z.number().int().nonnegative().optional(),
    })
    .default({}),
  /** Concrete next step the student can take. */
  suggestion: z.string().default(''),
});
export type ReviewFinding = z.infer<typeof ReviewFinding>;

export const ReviewReport = z.object({
  version: z.literal(1).default(1),
  passedSchema: z.boolean(),
  passedBuild: z.boolean(),
  findings: z.array(ReviewFinding).default([]),
  /** One or two sentences the student actually reads. */
  summary: z.string().default(''),
});
export type ReviewReport = z.infer<typeof ReviewReport>;
