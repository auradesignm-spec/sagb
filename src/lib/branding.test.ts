import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deriveLogoMark,
  isSafeLogoUrl,
  sanitizeSvgLogo,
  siteBrandingSchema,
  validateLogoBuffer,
} from './branding.ts';

test('isSafeLogoUrl accepts safe https, sticker, and uploaded branding URLs across all image extensions', () => {
  assert.equal(isSafeLogoUrl(''), true);
  assert.equal(isSafeLogoUrl('/stickers/sagb-logo.svg'), true);
  assert.equal(isSafeLogoUrl('/api/branding/logo/12345678-abcd-ef01-2345-6789abcdef01.png'), true);
  assert.equal(isSafeLogoUrl('/api/branding/logo/12345678-abcd-ef01-2345-6789abcdef01.gif'), true);
  assert.equal(isSafeLogoUrl('/api/branding/logo/12345678-abcd-ef01-2345-6789abcdef01.svg'), true);
  assert.equal(isSafeLogoUrl('/api/branding/logo/12345678-abcd-ef01-2345-6789abcdef01.avif'), true);
  assert.equal(isSafeLogoUrl('https://cdn.example.com/logo.gif'), true);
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

test('validateLogoBuffer accepts large PNG, animated GIF, and sanitized SVG while rejecting HTML/JS', () => {
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  png.set([0x49, 0x48, 0x44, 0x52], 12);
  // 4096 x 4096 (high resolution allowed!)
  png.set([0x00, 0x00, 0x10, 0x00], 16);
  png.set([0x00, 0x00, 0x10, 0x00], 20);
  const okPng = validateLogoBuffer(png);
  assert.equal(okPng.valid, true);
  assert.equal(okPng.mimeType, 'image/png');
  assert.equal(okPng.width, 4096);

  // GIF89a animated header
  const gif = new Uint8Array(10);
  gif.set(new TextEncoder().encode('GIF89a'), 0);
  gif[6] = 0x20;
  gif[7] = 0x01; // width 288
  gif[8] = 0x20;
  gif[9] = 0x01; // height 288
  const okGif = validateLogoBuffer(gif);
  assert.equal(okGif.valid, true);
  assert.equal(okGif.mimeType, 'image/gif');
  assert.equal(okGif.extension, 'gif');

  // SVG with injected script must be sanitized
  const dirtySvg = new TextEncoder().encode(
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><circle cx="10" cy="10" r="8"/></svg>'
  );
  const okSvg = validateLogoBuffer(dirtySvg);
  assert.equal(okSvg.valid, true);
  assert.equal(okSvg.mimeType, 'image/svg+xml');
  assert.equal(okSvg.sanitizedSvg?.includes('<script'), false);
  assert.equal(okSvg.sanitizedSvg?.includes('onload'), false);
  assert.equal(okSvg.sanitizedSvg?.includes('<circle'), true);

  // Non-image HTML payload rejected
  const fake = new TextEncoder().encode('<html><body><script>alert(1)</script></body></html>');
  assert.equal(validateLogoBuffer(fake).valid, false);
});

test('sanitizeSvgLogo strips foreignObject and javascript hrefs', () => {
  const cleaned = sanitizeSvgLogo(
    '<svg><foreignObject><div>bad</div></foreignObject><a href="javascript:alert(1)"><rect width="10" height="10"/></a></svg>'
  );
  assert.ok(cleaned);
  assert.equal(cleaned.includes('foreignObject'), false);
  assert.equal(cleaned.includes('javascript:'), false);
});

test('deriveLogoMark extracts first Unicode character safely', () => {
  assert.equal(deriveLogoMark('ساجب'), 'س');
  assert.equal(deriveLogoMark('SAGB'), 'S');
  assert.equal(deriveLogoMark('   '), 'س');
});
