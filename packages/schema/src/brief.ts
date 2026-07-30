import { z } from 'zod';

/**
 * The extractor's output: a faithful, structured reading of the uploaded CV.
 *
 * Two properties carried over from the original cv-extractor agent and worth
 * keeping: every entry cites where in the document it came from, and anything
 * the CV doesn't say stays absent rather than being invented. The web app shows
 * this back to the student as an editable form, so being wrong is recoverable —
 * being silently wrong is not.
 */

/** Where in the source document this came from, e.g. "Experience, page 1". */
const Source = z.string().default('');

export const BriefLink = z.object({
  label: z.string(),
  url: z.string(),
});

export const BriefPerson = z.object({
  name: z.string().default(''),
  email: z.string().default(''),
  phone: z.string().default(''),
  location: z.string().default(''),
  links: z.array(BriefLink).default([]),
});

export const BriefRole = z.object({
  organization: z.string(),
  role: z.string(),
  dates: z.string().default(''),
  location: z.string().default(''),
  bullets: z.array(z.string()).default([]),
  source: Source,
});

export const BriefDegree = z.object({
  institution: z.string(),
  qualification: z.string(),
  dates: z.string().default(''),
  location: z.string().default(''),
  focus: z.string().default(''),
  honors: z.string().default(''),
  source: Source,
});

export const BriefSkillGroup = z.object({
  group: z.string(),
  items: z.array(z.string()).default([]),
  source: Source,
});

export const BriefProject = z.object({
  title: z.string(),
  description: z.string().default(''),
  tech: z.array(z.string()).default([]),
  links: z.array(BriefLink).default([]),
  source: Source,
});

export const BriefAward = z.object({
  title: z.string(),
  organization: z.string().default(''),
  date: z.string().default(''),
  source: Source,
});

export const Brief = z.object({
  version: z.literal(1).default(1),
  status: z.enum(['complete', 'incomplete']).default('complete'),
  person: BriefPerson,
  languages: z
    .array(z.object({ language: z.string(), level: z.string().default('') }))
    .default([]),
  summary: z.string().default(''),
  experience: z.array(BriefRole).default([]),
  education: z.array(BriefDegree).default([]),
  skills: z.array(BriefSkillGroup).default([]),
  projects: z.array(BriefProject).default([]),
  certifications: z.array(BriefAward).default([]),
  awards: z.array(BriefAward).default([]),
  other: z.array(z.string()).default([]),
  /** Anything the extractor couldn't read or had to leave blank. Surfaced to the user. */
  notes: z.array(z.string()).default([]),
});
export type Brief = z.infer<typeof Brief>;
export type BriefRole = z.infer<typeof BriefRole>;
export type BriefDegree = z.infer<typeof BriefDegree>;
export type BriefProject = z.infer<typeof BriefProject>;
