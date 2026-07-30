import { fontStack, onColor, type Palette, type Theme } from '@portfolio/schema';

/**
 * Compiles a Theme object into the CSS custom properties that global.css and
 * every component consume. This is the whole "AI theming" surface: the model
 * chooses a handful of validated values, and this function is the only thing
 * that turns them into CSS. No model-authored stylesheet ever reaches a page.
 */

const DENSITY_SCALE = {
  compact: 0.8,
  comfortable: 1,
  airy: 1.25,
} as const;

const RADII = {
  sharp: { sm: '2px', md: '3px', lg: '4px' },
  soft: { sm: '0.375rem', md: '0.75rem', lg: '1.25rem' },
  round: { sm: '0.75rem', md: '1.25rem', lg: '2rem' },
} as const;

function paletteVars(p: Palette): string {
  return [
    `--color-bg: ${p.bg};`,
    `--color-surface: ${p.surface};`,
    `--color-border: ${p.border};`,
    `--color-text: ${p.text};`,
    `--color-text-muted: ${p.textMuted};`,
    `--color-accent: ${p.accent};`,
    `--color-accent2: ${p.accent2};`,
    // Derived rather than authored, so a button label is never unreadable
    // regardless of which accent the model picked.
    `--color-on-accent: ${onColor(p.accent)};`,
    `--color-accent-hover: color-mix(in srgb, ${p.accent} 82%, ${p.text});`,
    `--color-accent2-hover: color-mix(in srgb, ${p.accent2} 82%, ${p.text});`,
  ].join('\n    ');
}

export function themeCss(theme: Theme): string {
  const scale = DENSITY_SCALE[theme.density];
  const radius = RADII[theme.radius];
  const space = (rem: number) => `${(rem * scale).toFixed(4).replace(/\.?0+$/, '')}rem`;

  const display = theme.fonts.display ?? theme.fonts.sans;
  const mono = theme.fonts.mono ?? 'ibm-plex-mono';

  return `:root {
    ${paletteVars(theme.light)}

    --font-sans: ${fontStack(theme.fonts.sans)};
    --font-display: ${fontStack(display)};
    --font-mono: ${fontStack(mono)};

    --space-1: ${space(0.25)};
    --space-2: ${space(0.5)};
    --space-3: ${space(0.75)};
    --space-4: ${space(1)};
    --space-6: ${space(1.5)};
    --space-8: ${space(2)};
    --space-12: ${space(3)};
    --space-16: ${space(4)};
    --space-24: ${space(6)};

    --radius-sm: ${radius.sm};
    --radius-md: ${radius.md};
    --radius-lg: ${radius.lg};
    --radius-full: 9999px;

    --shadow-sm: 0 1px 3px rgba(0,0,0,0.08);
    --shadow-md: 0 4px 12px rgba(0,0,0,0.10);
    --shadow-lg: 0 8px 24px rgba(0,0,0,0.12);
  }
${
  theme.dark
    ? `
  /* Dark mode follows the OS by default; the toggle in the nav overrides it
     by stamping data-theme on <html>, so both directions need a rule. */
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme='light']) {
      ${paletteVars(theme.dark)}
      --shadow-sm: 0 1px 3px rgba(0,0,0,0.4);
      --shadow-md: 0 4px 12px rgba(0,0,0,0.45);
      --shadow-lg: 0 8px 24px rgba(0,0,0,0.5);
    }
  }

  :root[data-theme='dark'] {
    ${paletteVars(theme.dark)}
    --shadow-sm: 0 1px 3px rgba(0,0,0,0.4);
    --shadow-md: 0 4px 12px rgba(0,0,0,0.45);
    --shadow-lg: 0 8px 24px rgba(0,0,0,0.5);
  }
`
    : ''
}`;
}
