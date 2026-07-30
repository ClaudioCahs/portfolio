import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEME_PRESETS, THEME_PRESET_IDS } from './presets.js';
import {
  contrastRatio,
  describeContrastIssues,
  onColor,
  validateThemeContrast,
} from './theme.js';
import type { Theme } from './theme.js';

test('contrastRatio matches known WCAG values', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
  assert.equal(Math.round(contrastRatio('#ffffff', '#ffffff')), 1);
  // Mid grey on white is the canonical 4.54:1 example.
  assert.ok(Math.abs(contrastRatio('#767676', '#ffffff') - 4.54) < 0.05);
});

test('onColor picks the legible label for a button fill', () => {
  assert.equal(onColor('#1a1917'), '#ffffff');
  assert.equal(onColor('#fafaf8'), '#000000');
});

test('every shipped preset passes WCAG AA', () => {
  for (const id of THEME_PRESET_IDS) {
    const issues = validateThemeContrast(THEME_PRESETS[id] as Theme);
    assert.equal(
      issues.length,
      0,
      `preset "${id}" fails contrast:\n${describeContrastIssues(issues)}`,
    );
  }
});

test('an unreadable palette is rejected', () => {
  const bad: Theme = {
    ...(THEME_PRESETS['warm-minimal'] as Theme),
    light: {
      ...THEME_PRESETS['warm-minimal'].light,
      text: '#cccccc', // light grey on near-white
    },
  };
  const issues = validateThemeContrast(bad);
  assert.ok(issues.length > 0, 'expected the validator to catch light-grey body text');
});
