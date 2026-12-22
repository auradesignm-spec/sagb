import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(process.cwd());
const INDEX_CSS = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
      results.push(full);
    }
  }
  return results;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractBlock(css: string, marker: string): string {
  const idx = css.indexOf(marker);
  assert.ok(idx >= 0, `Expected CSS marker not found: ${marker}`);
  return css.slice(idx);
}

const LIGHT_SECTION = extractBlock(INDEX_CSS, 'Strict Light Mode Polarity');
const DARK_SECTION = INDEX_CSS.slice(
  INDEX_CSS.indexOf('Strict Dark Mode Polarity'),
  INDEX_CSS.indexOf('Strict Light Mode Polarity')
);

const SOURCE_FILES = [
  ...walkFiles(path.join(ROOT, 'src/components')),
  ...walkFiles(path.join(ROOT, 'src/lib')),
  ...walkFiles(path.join(ROOT, 'src/config')),
];

// Intentional saturated brand accent fills that always carry white text in both modes
const BRAND_ACCENT_HEXES = new Set([
  '#520303',
  '#5A0A0E',
  '#630404',
  '#6E0C12',
  '#8A0B0B',
  '#8F1219',
]);

test('core dark and light theme tokens maintain WCAG AA (>= 4.5:1) contrast', () => {
  assert.ok(contrastRatio('#ffffff', '#070709') >= 4.5, 'Dark body text must pass AA');
  assert.ok(contrastRatio('#ffffff', '#000000') >= 4.5, 'Dark surface text must pass AA');
  assert.ok(contrastRatio('#d94a4a', '#000000') >= 4.5, 'Dark accent text must pass AA');
  assert.ok(contrastRatio('#0a0a0a', '#ffffff') >= 4.5, 'Light body/surface text must pass AA');
  assert.ok(contrastRatio('#630404', '#ffffff') >= 4.5, 'Light accent text must pass AA');
  assert.ok(contrastRatio('#ffffff', '#5a0a0e') >= 4.5, 'White on maroon button must pass AA');
});

test('every dark solid bg-[#hex] utility in source files is mapped in html.light overrides', () => {
  const unmapped: string[] = [];
  const bgHexRe = /\bbg-\[(#[0-9a-fA-F]{6})\](?!\/)/g;

  for (const file of SOURCE_FILES) {
    const content = fs.readFileSync(file, 'utf8');
    for (const match of content.matchAll(bgHexRe)) {
      const hex = match[1].toUpperCase();
      if (BRAND_ACCENT_HEXES.has(hex)) continue;
      if (relativeLuminance(hex) >= 0.15) continue;

      const escapedSelector = `.bg-\\[\\${hex}\\]`;
      const hasExactLightMapping = LIGHT_SECTION.toUpperCase().includes(escapedSelector.toUpperCase());
      if (!hasExactLightMapping) {
        unmapped.push(`${path.relative(ROOT, file)}: bg-[${hex}]`);
      }
    }
  }

  assert.deepEqual(
    Array.from(new Set(unmapped)),
    [],
    'Dark background hex classes must be mapped in html.light inside src/index.css to prevent invisible text in light mode'
  );
});

test('every border-white/* and divide-white/* utility is mapped in html.light overrides', () => {
  const unmapped: string[] = [];
  const re = /\b((?:border|divide)-white\/(?:\[0?\.[0-9]+\]|[0-9]+))/g;

  for (const file of SOURCE_FILES) {
    const content = fs.readFileSync(file, 'utf8');
    for (const match of content.matchAll(re)) {
      const cls = match[1];
      const cssEscaped = cls
        .replaceAll('/', '\\/')
        .replaceAll('[', '\\[')
        .replaceAll(']', '\\]')
        .replaceAll('.', '\\.');
      if (!LIGHT_SECTION.includes(`.${cssEscaped}`)) {
        unmapped.push(`${path.relative(ROOT, file)}: ${cls}`);
      }
    }
  }

  assert.deepEqual(
    Array.from(new Set(unmapped)),
    [],
    'White border/divider utilities must be mapped to ink borders in html.light'
  );
});

test('all pale *-200 status text utilities and dark maroon text tokens are polarity-mapped', () => {
  const unmapped: string[] = [];

  for (const file of SOURCE_FILES) {
    const content = fs.readFileSync(file, 'utf8');

    // Check pale text-*-200 classes (readable on dark, invisible on light unless mapped)
    for (const match of content.matchAll(/\btext-(red|amber|emerald|sky)-200\b/g)) {
      const cls = match[0];
      if (!LIGHT_SECTION.includes(`.${cls}`)) {
        unmapped.push(`${path.relative(ROOT, file)}: ${cls} missing in html.light`);
      }
    }

    // Check bare dark maroon text classes (must map in html.dark unless paired with dark:text-*)
    for (const match of content.matchAll(/\btext-\[(#5A0A0E|#6E0C12|#8F1219)\]/gi)) {
      const hex = match[1].toUpperCase();
      const selector = `.text-\\[\\${hex}\\]`.toUpperCase();
      if (!DARK_SECTION.toUpperCase().includes(selector)) {
        unmapped.push(`${path.relative(ROOT, file)}: text-[${hex}] missing in html.dark`);
      }
    }
  }

  assert.deepEqual(Array.from(new Set(unmapped)), []);
});
