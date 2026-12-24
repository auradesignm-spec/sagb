import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFICIAL_SAGB_LOGO_URL } from './branding';
import {
  buildPdfDocumentTitle,
  resolvePrintLogoSrc,
  SAGB_PRINT_FALLBACK_LOGO_DATA_URI,
} from './printReport';

test('SAGB_PRINT_FALLBACK_LOGO_DATA_URI is a self-contained crisp maroon SVG data URI', () => {
  assert.ok(SAGB_PRINT_FALLBACK_LOGO_DATA_URI.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.ok(decodeURIComponent(SAGB_PRINT_FALLBACK_LOGO_DATA_URI).includes('#5A0A0E'));
  assert.ok(decodeURIComponent(SAGB_PRINT_FALLBACK_LOGO_DATA_URI).includes('<svg'));
});

test('resolvePrintLogoSrc returns safe local/https/data logo or falls back cleanly to official emblem', () => {
  assert.equal(resolvePrintLogoSrc(''), OFFICIAL_SAGB_LOGO_URL);
  assert.equal(resolvePrintLogoSrc(undefined), OFFICIAL_SAGB_LOGO_URL);
  assert.equal(resolvePrintLogoSrc('javascript:alert(1)'), OFFICIAL_SAGB_LOGO_URL);
  assert.equal(
    resolvePrintLogoSrc('https://cdn.example.com/logo.png'),
    'https://cdn.example.com/logo.png'
  );
  assert.equal(
    resolvePrintLogoSrc(SAGB_PRINT_FALLBACK_LOGO_DATA_URI),
    SAGB_PRINT_FALLBACK_LOGO_DATA_URI
  );
});

test('buildPdfDocumentTitle sanitizes filename characters and includes item count and date', () => {
  const title = buildPdfDocumentTitle('تقرير:الأفكار/المحددة', 4);
  assert.ok(!/[<>:"/\\|?*]/.test(title));
  assert.match(title, /-4-\d{4}-\d{2}-\d{2}$/);
});
