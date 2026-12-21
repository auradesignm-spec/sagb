import assert from 'node:assert/strict';
import test from 'node:test';
import { nextThemeMode, normalizeTheme } from './theme.ts';

test('normalizeTheme defaults safely to dark and accepts only light or dark', () => {
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme(null), 'dark');
  assert.equal(normalizeTheme('sepia'), 'dark');
  assert.equal(normalizeTheme(undefined), 'dark');
});

test('nextThemeMode toggles strictly between dark and light', () => {
  assert.equal(nextThemeMode('dark'), 'light');
  assert.equal(nextThemeMode('light'), 'dark');
});
