import { z } from 'zod';

/**
 * The theme is the *only* thing the AI is allowed to decide about visual design,
 * and even here it picks values from a constrained space rather than writing CSS.
 *
 * Two guardrails are non-negotiable:
 *   1. Fonts come from a self-hosted allowlist (see FONT_FAMILIES). No CDN — a
 *      Google Fonts request leaks the visitor's IP to a third party, which is a
 *      real GDPR problem for EU students.
 *   2. Palettes are contrast-checked to WCAG AA. A student must never be shipped
 *      a site they can't read. `validateThemeContrast` is the gate; the AI layer
 *      retries with the failures fed back as the error message.
 */

const Hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'must be a 6-digit hex colour like #1a1917');

// ---------------------------------------------------------------------------
// Fonts — self-hosted allowlist
// ---------------------------------------------------------------------------

export interface FontFamily {
  /** CSS font-family name as declared by the @font-face rules. */
  readonly css: string;
  /** Fallback stack appended after the webfont. */
  readonly stack: string;
  readonly kind: 'sans' | 'serif' | 'mono';
  /** Shown in the picker instead of the technical id. */
  readonly label: string;
  readonly feel: string;
}

export const FONT_FAMILIES = {
  inter: {
    css: 'Inter',
    stack: `'Segoe UI', system-ui, -apple-system, sans-serif`,
    kind: 'sans',
    label: 'Inter',
    feel: 'Clean and neutral. The safe modern default.',
  },
  manrope: {
    css: 'Manrope',
    stack: `system-ui, -apple-system, sans-serif`,
    kind: 'sans',
    label: 'Manrope',
    feel: 'Rounded and friendly without being childish.',
  },
  'space-grotesk': {
    css: 'Space Grotesk',
    stack: `system-ui, -apple-system, sans-serif`,
    kind: 'sans',
    label: 'Space Grotesk',
    feel: 'Technical and a bit quirky. Reads as engineering.',
  },
  'source-serif-4': {
    css: 'Source Serif 4',
    stack: `Georgia, 'Times New Roman', serif`,
    kind: 'serif',
    label: 'Source Serif',
    feel: 'Editorial and considered. Good for writing-heavy sites.',
  },
  fraunces: {
    css: 'Fraunces',
    stack: `Georgia, 'Times New Roman', serif`,
    kind: 'serif',
    label: 'Fraunces',
    feel: 'Expressive and warm. Strong personality in headings.',
  },
  'ibm-plex-mono': {
    css: 'IBM Plex Mono',
    stack: `'Fira Mono', Consolas, monospace`,
    kind: 'mono',
    label: 'IBM Plex Mono',
    feel: 'Terminal energy. Deliberately unpolished.',
  },
} as const satisfies Record<string, FontFamily>;

export type FontId = keyof typeof FONT_FAMILIES;
export const FONT_IDS = Object.keys(FONT_FAMILIES) as [FontId, ...FontId[]];
export const FontIdSchema = z.enum(FONT_IDS);

/** Full CSS `font-family` value for a font id, webfont first then fallbacks. */
export function fontStack(id: FontId): string {
  const f = FONT_FAMILIES[id];
  return `'${f.css}', ${f.stack}`;
}

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------

export const Palette = z.object({
  bg: Hex,
  surface: Hex,
  border: Hex,
  text: Hex,
  textMuted: Hex,
  /** Primary accent. Used for links and primary buttons — must pass AA as text. */
  accent: Hex,
  /** Secondary accent. Decorative only (underlines, dots, tag fills). */
  accent2: Hex,
});
export type Palette = z.infer<typeof Palette>;

export const Density = z.enum(['compact', 'comfortable', 'airy']);
export const Radius = z.enum(['sharp', 'soft', 'round']);
export const HeroVisualStyle = z.enum(['abstract_shape', 'monogram', 'photo', 'none']);

export const Theme = z.object({
  /** Short human name for the theme, e.g. "Warm editorial". */
  name: z.string().default('Custom'),
  light: Palette,
  /** Optional dark variant. When absent the builder derives one. */
  dark: Palette.optional(),
  fonts: z.object({
    sans: FontIdSchema,
    /** Headings. Falls back to `sans` when omitted. */
    display: FontIdSchema.optional(),
    mono: FontIdSchema.optional(),
  }),
  density: Density.default('comfortable'),
  radius: Radius.default('soft'),
  heroVisual: HeroVisualStyle.default('abstract_shape'),
});
export type Theme = z.infer<typeof Theme>;

// ---------------------------------------------------------------------------
// Contrast — WCAG 2.1 relative luminance
// ---------------------------------------------------------------------------

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, 1–21. AA needs 4.5 for body text, 3.0 for large text/UI. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Whichever of black/white reads better on `bg` — never hardcode white on a button. */
export function onColor(bg: string): '#ffffff' | '#000000' {
  return contrastRatio(bg, '#ffffff') >= contrastRatio(bg, '#000000') ? '#ffffff' : '#000000';
}

export interface ContrastIssue {
  pair: string;
  ratio: number;
  required: number;
  hint: string;
}

const AA_TEXT = 4.5;
const AA_LARGE = 3.0;

/**
 * Checks the pairs that actually carry text. `accent2` is held to the large-text
 * bar only because the template uses it decoratively (section underlines, dots,
 * tag fills) and never as body copy.
 */
export function validatePaletteContrast(p: Palette, label = 'palette'): ContrastIssue[] {
  const issues: ContrastIssue[] = [];
  const check = (
    name: string,
    fg: string,
    bg: string,
    required: number,
    hint: string,
  ) => {
    const ratio = contrastRatio(fg, bg);
    if (ratio < required) {
      issues.push({
        pair: `${label}: ${name} (${fg} on ${bg})`,
        ratio: Math.round(ratio * 100) / 100,
        required,
        hint,
      });
    }
  };

  check('body text on background', p.text, p.bg, AA_TEXT, 'darken `text` or lighten `bg`');
  check('body text on surface', p.text, p.surface, AA_TEXT, 'move `surface` closer to `bg`');
  check('muted text on background', p.textMuted, p.bg, AA_TEXT, 'darken `textMuted`');
  check('link colour on background', p.accent, p.bg, AA_TEXT, 'darken `accent`');
  check('link colour on surface', p.accent, p.surface, AA_TEXT, 'darken `accent`');
  check(
    'button label on accent',
    onColor(p.accent),
    p.accent,
    AA_TEXT,
    'pick an `accent` that is clearly dark or clearly light, not mid-tone',
  );
  check('secondary accent on background', p.accent2, p.bg, AA_LARGE, 'darken `accent2`');

  return issues;
}

export function validateThemeContrast(theme: Theme): ContrastIssue[] {
  return [
    ...validatePaletteContrast(theme.light, 'light'),
    ...(theme.dark ? validatePaletteContrast(theme.dark, 'dark') : []),
  ];
}

/** Human-readable failure text — fed straight back to the model on a retry. */
export function describeContrastIssues(issues: ContrastIssue[]): string {
  return issues
    .map(
      (i) =>
        `- ${i.pair}: contrast ${i.ratio}:1, needs at least ${i.required}:1 — ${i.hint}`,
    )
    .join('\n');
}
