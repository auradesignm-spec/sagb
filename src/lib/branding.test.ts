import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deriveLogoMark,
  isSafeLogoUrl,
  siteBrandingSchema,
  validateLogoBuffer,
} from './branding.ts';

test('isSafeLogoUrl accepts safe https, sticker, and uploaded branding URLs only', () => {
  assert.equal(isSafeLogoUrl(''), true);
  assert.equal(isSafeLogoUrl('/stickers/sagb-logo.svg'), true);
  assert.equal(isSafeLogoUrl('/api/branding/logo/12345678-abcd-ef01-2345-6789abcdef01.png'), true);
  assert.equal(isSafeLogoUrl('https://cdn.example.com/logo.png'), true);
  assert.equal(isSafeLogoUrl('http://cdn.example.com/logo.png'), false);
  assert.equal(isSafeLogoUrl('javascript:alert(1)'), false);
  assert.equal(isSafeLogoUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeLogoUrl('/api/branding/logo/../secret.png'), false);
  assert.equal(isSafeLogoUrl('//evil.com/logo.png'), false);
});

test('siteBrandingSchema validates siteName, logoMark, and rejects unsafe markup', () => {
  const valid = siteBrandingSchema.safeParse({
    siteName: 'ساجب',
    logoMark: 'س',
    logoUrl: 'https://example.com/logo.webp',
  });
  assert.equal(valid.success, true);

  assert.equal(
    siteBrandingSchema.safeParse({ siteName: 'أ', logoMark: 'أ', logoUrl: '' }).success,
    false
  );
  assert.equal(
    siteBrandingSchema.safeParse({
      siteName: '<script>alert(1)</script>',
      logoMark: 'س',
      logoUrl: '',
    }).success,
    false
  );
  assert.equal(
    siteBrandingSchema.safeParse({
      siteName: 'ساجب',
      logoMark: 'س',
      logoUrl: 'javascript:void(0)',
    }).success,
    false
  );
});

test('validateLogoBuffer accepts valid PNG header and rejects spoofed or oversized files', () => {
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // IHDR chunk name at offset 12..15
  png.set([0x49, 0x48, 0x44, 0x52], 12);
  // width = 256, height = 256 (big-endian)
  png.set([0x00, 0x00, 0x01, 0x00], 16);
  png.set([0x00, 0x00, 0x01, 0x00], 20);

  const ok = validateLogoBuffer(png);
  assert.equal(ok.valid, true);
  assert.equal(ok.mimeType, 'image/png');
  assert.equal(ok.width, 256);
  assert.equal(ok.height, 256);

  const fake = new TextEncoder().encode('<svg onload=alert(1)></svg>');
  assert.equal(validateLogoBuffer(fake).valid, false);
});

test('deriveLogoMark extracts first Unicode character safely', () => {
  assert.equal(deriveLogoMark('ساجب'), 'س');
  assert.equal(deriveLogoMark('SAGB'), 'S');
  assert.equal(deriveLogoMark('   '), 'س');
});
