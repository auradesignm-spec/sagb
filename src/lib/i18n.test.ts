import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { formatEnglishNumber, formatPortalDate, formatPortalDateTime } from './i18n';
import { formatArabicDate, formatArabicDateTime } from './rbac';
import { formatMuscatDateOnly, formatMuscatDateTime } from './governance';
import { formatMuscatDateTime as formatEmailMuscatDateTime } from './email';
import { formatMuscatChallengeDeadline } from './gamification';

const NON_LATIN_DIGITS_RE = /[\u0660-\u0669\u06F0-\u06F9]/;

test('all numeric and date formatters always emit English (0-9) digits', () => {
  const sampleIso = '2026-12-22T14:35:00Z';
  const outputs = [
    formatEnglishNumber(3120),
    formatEnglishNumber(0),
    formatEnglishNumber(Number.NaN),
    formatPortalDate(sampleIso, 'ar'),
    formatPortalDate(sampleIso, 'en'),
    formatPortalDateTime(sampleIso, 'ar'),
    formatPortalDateTime(sampleIso, 'en'),
    formatArabicDate(sampleIso),
    formatArabicDateTime(sampleIso),
    formatMuscatDateTime(sampleIso, 'ar'),
    formatMuscatDateTime(sampleIso, 'en'),
    formatMuscatDateOnly(sampleIso, 'ar'),
    formatMuscatDateOnly(sampleIso, 'en'),
    formatEmailMuscatDateTime(sampleIso),
    formatMuscatChallengeDeadline('2026-12-25T18:30', 'ar'),
    formatMuscatChallengeDeadline('2026-12-25', 'ar'),
  ];

  for (const out of outputs) {
    assert.equal(
      NON_LATIN_DIGITS_RE.test(out),
      false,
      `Expected only English digits, got: ${out}`
    );
  }

  assert.equal(formatEnglishNumber(3120), '3,120');
  assert.match(formatMuscatChallengeDeadline('2026-12-25T18:30', 'ar'), /25/);
});

test('source files never pass bare Arabic locales to Intl or toLocale*', () => {
  const bareArabicLocaleRe = /['"]ar(?:-[A-Z]{2})?['"]/;
  const intlOrLocaleRe = /\b(?:Intl\.(?:NumberFormat|DateTimeFormat)|toLocale(?:String|DateString|TimeString))/;
  const srcRoot = path.resolve(process.cwd(), 'src');

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry.name) || entry.name.endsWith('.test.ts')) continue;
      const lines = fs.readFileSync(full, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        if (intlOrLocaleRe.test(line) && bareArabicLocaleRe.test(line)) {
          assert.fail(
            `Bare Arabic locale found in ${path.relative(process.cwd(), full)}:${idx + 1}: ${line.trim()}`
          );
        }
      });
    }
  }

  walk(srcRoot);
});
