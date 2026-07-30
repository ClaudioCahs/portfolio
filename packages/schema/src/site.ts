import { z } from 'zod';
import { Slot } from './slots.js';
import { Theme } from './theme.js';

/**
 * Everything that used to be a literal inside BaseLayout.astro and Hero.astro.
 * If a value is specific to one person, it belongs here — not in the template.
 */
export const SiteConfig = z.object({
  /** Full name, shown in the nav and used for the document title. */
  name: z.string().min(1),
  /** Monogram for the hero mark. Derived from `name` when omitted. */
  initials: z.string().max(3).optional(),
  tagline: z.string().default(''),
  /** BCP-47, drives <html lang>. */
  language: z.string().default('en'),
  /** First one is treated as primary. */
  emails: z.array(z.string().email()).default([]),
  links: z
    .array(z.object({ label: z.string().min(1), href: z.string().min(1) }))
    .default([]),
  /** Public-relative path to the CV, e.g. /cv.pdf. Null hides every CV button. */
  cvPath: z.string().nullable().default(null),
  cvLabel: z.string().default('Download CV'),
  copyright: z.string().default(''),
  seo: z
    .object({
      title: z.string().optional(),
      description: z.string().default(''),
    })
    .default({ description: '' }),
});
export type SiteConfig = z.infer<typeof SiteConfig>;

export const Page = z.object({
  /** '' is the home page; otherwise a URL segment like 'about'. */
  slug: z
    .string()
    .regex(/^[a-z0-9-]*$/, 'lowercase letters, numbers and dashes only'),
  /** Nav label and <title> fragment. */
  title: z.string().min(1),
  description: z.string().default(''),
  /** Hidden pages still build and are reachable by URL, just not linked in the nav. */
  hiddenFromNav: z.boolean().default(false),
  slots: z.array(Slot).default([]),
});
export type Page = z.infer<typeof Page>;

/**
 * The complete input to a build. One JSON file in, one static site out.
 * This is what the web app stores per project and what the editor mutates.
 */
export const Portfolio = z.object({
  version: z.literal(1).default(1),
  site: SiteConfig,
  theme: Theme,
  pages: z.array(Page).min(1),
});
export type Portfolio = z.infer<typeof Portfolio>;

/** "Ada Lovelace" -> "AL". Used for the monogram hero when no photo is supplied. */
export function deriveInitials(name: string): string {
  const parts = name
    .split(/\s+/)
    .map((p) => p.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

/** Nav entries derived from the page list — never hand-maintained. */
export function navLinks(pages: Page[]): { label: string; href: string }[] {
  return pages
    .filter((p) => !p.hiddenFromNav)
    .map((p) => ({ label: p.title, href: p.slug === '' ? '/' : `/${p.slug}` }));
}

/**
 * The marker the interviewer puts on copy it drafted, so the editor can flag
 * "we wrote this — check it".
 */
export const DRAFT_MARKER = '[DRAFT] ';

/**
 * Removes draft markers from every string in a portfolio.
 *
 * The marker is a hint for the editor, never something a visitor should see.
 * Three components used to strip it themselves, which meant it rendered
 * literally in the other eight slot types — a `[DRAFT] ` sitting in a timeline
 * bullet on a finished site. Doing it once here covers every slot type, and
 * keeps the marker in the stored data where the editor still needs it.
 */
export function stripDraftMarkers<T>(value: T): T {
  if (typeof value === 'string') {
    return value.split(DRAFT_MARKER).join('') as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripDraftMarkers(item)) as T;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        stripDraftMarkers(item),
      ]),
    ) as T;
  }
  return value;
}

/** True when any copy in the portfolio is still marked as a draft. */
export function hasDraftMarkers(value: unknown): boolean {
  return JSON.stringify(value ?? null).includes('[DRAFT]');
}
