import type { Theme } from './theme.js';

/**
 * Hand-built starting points. The themer picks one as a base and adjusts it, so
 * even a wildly off-brief AI response lands somewhere legible. Every preset is
 * contrast-checked by the test suite — if you edit one, run the tests.
 */
export const THEME_PRESETS = {
  'warm-minimal': {
    name: 'Warm minimal',
    light: {
      bg: '#fafaf8',
      surface: '#f2f1ee',
      border: '#e0ddd8',
      text: '#1a1917',
      textMuted: '#615e56',
      accent: '#4f46e5',
      accent2: '#d9600a',
    },
    dark: {
      bg: '#16151a',
      surface: '#201f26',
      border: '#33313c',
      text: '#f4f3f0',
      textMuted: '#a9a5b3',
      accent: '#a5b4fc',
      accent2: '#fdba74',
    },
    fonts: { sans: 'inter', display: 'inter' },
    density: 'comfortable',
    radius: 'soft',
    heroVisual: 'abstract_shape',
  },

  editorial: {
    name: 'Editorial',
    light: {
      bg: '#fdfcfa',
      surface: '#f4f1ea',
      border: '#e2ddd1',
      text: '#1c1a17',
      textMuted: '#5c574d',
      accent: '#1f5f4b',
      accent2: '#a6521a',
    },
    dark: {
      bg: '#141513',
      surface: '#1e201c',
      border: '#33362f',
      text: '#f2f0ea',
      textMuted: '#a8a596',
      accent: '#7fd4b4',
      accent2: '#e8a87c',
    },
    fonts: { sans: 'inter', display: 'source-serif-4' },
    density: 'airy',
    radius: 'sharp',
    heroVisual: 'monogram',
  },

  terminal: {
    name: 'Terminal',
    light: {
      bg: '#f7f7f5',
      surface: '#ebebe7',
      border: '#d5d5cd',
      text: '#17181a',
      textMuted: '#56585c',
      accent: '#0f6d4f',
      accent2: '#8a4b12',
    },
    dark: {
      bg: '#0d0f12',
      surface: '#16191d',
      border: '#282c33',
      text: '#e8eaed',
      textMuted: '#9aa0a8',
      accent: '#5fd39d',
      accent2: '#e0b072',
    },
    fonts: { sans: 'ibm-plex-mono', display: 'ibm-plex-mono', mono: 'ibm-plex-mono' },
    density: 'compact',
    radius: 'sharp',
    heroVisual: 'abstract_shape',
  },

  playful: {
    name: 'Playful',
    light: {
      bg: '#fffdf9',
      surface: '#fdf1e3',
      border: '#f3ddc4',
      text: '#20180f',
      textMuted: '#6a5844',
      accent: '#b3391a',
      accent2: '#1d6ea8',
    },
    dark: {
      bg: '#1a1410',
      surface: '#251d16',
      border: '#3b2f24',
      text: '#faf3ea',
      textMuted: '#b8a691',
      accent: '#ff9d7a',
      accent2: '#8ac6ee',
    },
    fonts: { sans: 'manrope', display: 'fraunces' },
    density: 'comfortable',
    radius: 'round',
    heroVisual: 'abstract_shape',
  },

  technical: {
    name: 'Technical',
    light: {
      bg: '#fbfcfd',
      surface: '#eff2f6',
      border: '#dbe1e9',
      text: '#12161c',
      textMuted: '#525c6b',
      accent: '#1a5ec4',
      accent2: '#0f7361',
    },
    dark: {
      bg: '#0e1116',
      surface: '#171b22',
      border: '#272d38',
      text: '#eef1f5',
      textMuted: '#98a2b1',
      accent: '#8ab4f8',
      accent2: '#6dd3bd',
    },
    fonts: { sans: 'space-grotesk', display: 'space-grotesk', mono: 'ibm-plex-mono' },
    density: 'comfortable',
    radius: 'soft',
    heroVisual: 'abstract_shape',
  },
} as const satisfies Record<string, Theme>;

export type ThemePresetId = keyof typeof THEME_PRESETS;
export const THEME_PRESET_IDS = Object.keys(THEME_PRESETS) as ThemePresetId[];

/** Copy so callers can mutate their theme without editing the preset. */
export function presetTheme(id: ThemePresetId): Theme {
  return structuredClone(THEME_PRESETS[id]) as Theme;
}

export const DEFAULT_THEME_ID: ThemePresetId = 'warm-minimal';
