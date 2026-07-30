import {
  describeContrastIssues,
  FONT_FAMILIES,
  presetTheme,
  Theme,
  THEME_PRESETS,
  validateThemeContrast,
  type DesignIntent,
  type Theme as ThemeType,
  type ThemePresetId,
} from '@portfolio/schema';
import { callWithSchema, MODELS } from './client.js';

/**
 * Stage 3 — the theme.
 *
 * This is the entire "AI decides how it looks" surface, and it is deliberately
 * narrow: the model returns a small object of validated tokens, never CSS. The
 * contrast check runs as `extraValidate`, so an unreadable palette comes back as
 * a retry with the exact failing ratios rather than shipping to a student.
 */

const fontMenu = Object.entries(FONT_FAMILIES)
  .map(([id, f]) => `  ${id} (${f.kind}) — ${f.feel}`)
  .join('\n');

const presetMenu = Object.entries(THEME_PRESETS)
  .map(([id, t]) => `  ${id} — ${t.name}`)
  .join('\n');

const SYSTEM = `You choose the visual theme for a student's portfolio site.

You return a small set of design tokens. You never write CSS — the tokens are
compiled into the stylesheet for you, and the site is built from a fixed template.

FONTS — pick only from this list. They are self-hosted; nothing else is available.
${fontMenu}

Set "sans" for body text and "display" for headings. They can be the same. Pairing
a serif display with a sans body reads editorial; using one family throughout reads
clean and modern; the mono family throughout reads technical and deliberate.

COLOUR — return a light palette and a dark palette, seven colours each:
  bg         page background
  surface    cards, footer, subtle raised areas — close to bg, not a big jump
  border     hairlines; must be visible against both bg and surface
  text       body copy
  textMuted  secondary copy, still readable body text — not decorative grey
  accent     links and primary buttons
  accent2    decorative only: section underlines, dots, tag fills

Hard requirement: this must pass WCAG AA. text, textMuted and accent each need at
least 4.5:1 against both bg and surface. If you are told a pair fails, fix that
specific colour — usually by darkening it in the light palette or lightening it in
the dark one — and keep the rest of the palette intact.

Do not use pure #000000 on #ffffff. Slightly-off neutrals look considered; pure
black on pure white looks unfinished.

OTHER TOKENS
  density     compact | comfortable | airy — how much whitespace
  radius      sharp | soft | round — corner treatment
  heroVisual  abstract_shape | monogram | photo | none

STARTING POINTS — you may adapt one of these rather than starting from nothing:
${presetMenu}

Interpret the student's words generously. "Playful" does not mean neon; it means
warm, rounded, a bit of colour. "Professional" does not mean grey; it means quiet
and confident. If they named reference sites, use what they said they liked about
them rather than guessing at those sites' actual colours.

Call submit_theme with your answer.`;

export interface ThemeRequest {
  intent: DesignIntent;
  /** Used only for flavour: a chemistry student and a designer read "clean" differently. */
  context?: string;
}

export async function generateTheme(request: ThemeRequest): Promise<ThemeType> {
  const { intent } = request;

  const brief = [
    `Vibe they described: ${intent.vibe || '(they did not say)'}`,
    intent.palettePreference ? `Colour preference: ${intent.palettePreference}` : '',
    intent.typographyPreference ? `Type preference: ${intent.typographyPreference}` : '',
    `Hero: ${intent.heroPreference}`,
    intent.prefersDark ? 'They said they prefer dark mode.' : '',
    intent.references.length
      ? `Reference sites:\n${intent.references
          .map((r) => `  - ${r.url}: ${r.whatWeLike}`)
          .join('\n')}`
      : '',
    request.context ? `\nAbout them: ${request.context}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return callWithSchema({
    model: MODELS.themer,
    system: SYSTEM,
    messages: [{ role: 'user', content: `${brief}\n\nChoose a theme for this student.` }],
    toolName: 'submit_theme',
    toolDescription: 'Submit the design tokens for the site.',
    schema: Theme,
    maxTokens: 4000,
    // The guardrail. A failure here is fed back verbatim and the model retries.
    extraValidate: (theme) => {
      const issues = validateThemeContrast(theme);
      if (issues.length === 0) return [];
      return describeContrastIssues(issues).split('\n');
    },
  });
}

/**
 * Used when the student picks a theme from the gallery rather than describing
 * one, and as the fallback if the model can't produce a legible palette.
 */
export function themeFromPreset(id: ThemePresetId, intent?: DesignIntent): ThemeType {
  const theme = presetTheme(id);
  if (intent?.heroPreference) theme.heroVisual = intent.heroPreference;
  return theme;
}
