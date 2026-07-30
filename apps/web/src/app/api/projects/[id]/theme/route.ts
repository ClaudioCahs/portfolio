import { composePortfolio, generateTheme, themeFromPreset } from '@portfolio/ai';
import {
  THEME_PRESET_IDS,
  Theme,
  describeContrastIssues,
  validateThemeContrast,
  type ThemePresetId,
} from '@portfolio/schema';
import { z } from 'zod';
import { saveRevision, updateProject } from '@/lib/store';
import { describeError, fail, loadOwnedProject, ok } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

const Body = z.object({
  /** 'generate' asks the model; a preset id picks one from the gallery. */
  source: z.union([z.literal('generate'), z.enum(THEME_PRESET_IDS as [string, ...string[]])]),
  /** A direct theme edit from the customiser. */
  theme: Theme.optional(),
});

/**
 * Stage 3: settle the theme, then compose spec + theme into the buildable
 * portfolio document.
 */
export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const result = await loadOwnedProject(id);
  if ('error' in result) return result.error;
  const project = result.project;

  if (!project.spec) return fail('Finish the questions first.', 409);

  const body = Body.safeParse(await request.json().catch(() => ({ source: 'generate' })));
  if (!body.success) return fail('That theme request was malformed.');

  try {
    let theme;

    if (body.data.theme) {
      // A hand-tuned palette gets the same contrast gate as a generated one —
      // the guardrail protects the student from us and from themselves.
      const issues = validateThemeContrast(body.data.theme);
      if (issues.length > 0) {
        return fail(
          'Those colours are too low-contrast to read. Try a darker text or a lighter background.',
          422,
          describeContrastIssues(issues).split('\n'),
        );
      }
      theme = body.data.theme;
    } else if (body.data.source === 'generate') {
      theme = await generateTheme({
        intent: project.spec.designIntent,
        context: project.spec.purpose,
      });
    } else {
      theme = themeFromPreset(body.data.source as ThemePresetId, project.spec.designIntent);
    }

    const portfolio = composePortfolio(project.spec, theme);
    saveRevision(id, 'portfolio', portfolio);
    updateProject(id, { portfolio, status: 'building', review: null, error: null });

    return ok({ theme, portfolio });
  } catch (error) {
    const message = describeError(error);
    updateProject(id, { error: message });
    return fail(message, 502);
  }
}
