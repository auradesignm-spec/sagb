import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatChannel, MemberProfile } from '../types/sagb';
import {
  BUILT_IN_STICKERS,
  canUserUploadSticker,
  groupStickersByPack,
  isSafeStickerUrl,
  STICKER_MAX_BYTES,
  validateStickerBuffer,
} from './stickers';

function makePngBytes(width: number, height: number, extraBytes = 0): Uint8Array {
  const buf = new Uint8Array(24 + extraBytes);
  // PNG signature
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // IHDR length = 13
  buf.set([0x00, 0x00, 0x00, 0x0d], 8);
  // "IHDR"
  buf.set([0x49, 0x48, 0x44, 0x52], 12);
  // Width BE
  buf[16] = (width >>> 24) & 0xff;
  buf[17] = (width >>> 16) & 0xff;
  buf[18] = (width >>> 8) & 0xff;
  buf[19] = width & 0xff;
  // Height BE
  buf[20] = (height >>> 24) & 0xff;
  buf[21] = (height >>> 16) & 0xff;
  buf[22] = (height >>> 8) & 0xff;
  buf[23] = height & 0xff;
  return buf;
}

function makeWebpVp8xBytes(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(30);
  // "RIFF"
  buf.set([0x52, 0x49, 0x46, 0x46], 0);
  // "WEBP"
  buf.set([0x57, 0x45, 0x42, 0x50], 8);
  // "VP8X"
  buf.set([0x56, 0x50, 0x38, 0x58], 12);
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff;
  buf[25] = (w >>> 8) & 0xff;
  buf[26] = (w >>> 16) & 0xff;
  buf[27] = h & 0xff;
  buf[28] = (h >>> 8) & 0xff;
  buf[29] = (h >>> 16) & 0xff;
  return buf;
}

const mkUser = (overrides: Partial<MemberProfile> = {}): MemberProfile => ({
  uid: 'u1',
  displayName: 'ريم الشهري',
  title: 'مصممة',
  role: 'member',
  approvalStatus: 'approved',
  onboardingCompleted: true,
  onboardingStatus: 'approved',
  points: 100,
  departmentIds: ['ideas'],
  headDepartmentIds: [],
  writeDepartmentIds: ['ideas'],
  achievements: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

const mkChannel = (overrides: Partial<ChatChannel> = {}): ChatChannel => ({
  id: 'ideas',
  name: 'الأفكار',
  description: 'الأفكار',
  departmentSlug: 'ideas',
  sendPermission: 'all',
  allowMedia: true,
  allowLinks: true,
  allowVoiceNotes: true,
  allowStickers: true,
  stickerUploadPermission: 'admins_and_heads',
  locked: false,
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'admin',
  ...overrides,
});

test('validateStickerBuffer accepts valid PNG and WebP within 512x512 and 512KB', () => {
  const png = validateStickerBuffer(makePngBytes(512, 512));
  assert.equal(png.valid, true);
  assert.equal(png.mimeType, 'image/png');
  assert.equal(png.width, 512);
  assert.equal(png.height, 512);

  const webp = validateStickerBuffer(makeWebpVp8xBytes(256, 300));
  assert.equal(webp.valid, true);
  assert.equal(webp.mimeType, 'image/webp');
  assert.equal(webp.width, 256);
  assert.equal(webp.height, 300);
});

test('validateStickerBuffer rejects spoofed MIME, oversized dims, and files over 512KB', () => {
  // Random bytes (spoofed JPEG / HTML)
  assert.equal(validateStickerBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])).valid, false);
  // Oversized PNG dimensions
  assert.equal(validateStickerBuffer(makePngBytes(513, 256)).valid, false);
  // Too small
  assert.equal(validateStickerBuffer(makePngBytes(16, 16)).valid, false);
  // Exceeds 512 KB cap
  assert.equal(validateStickerBuffer(makePngBytes(256, 256, STICKER_MAX_BYTES)).valid, false);
});

test('canUserUploadSticker enforces allowStickers and upload permission tiers', () => {
  const member = mkUser({ uid: 'm1', departmentIds: ['ideas'] });
  const head = mkUser({ uid: 'h1', role: 'head', departmentIds: ['ideas'], headDepartmentIds: ['ideas'] });
  const admin = mkUser({ uid: 'a1', role: 'admin' });

  assert.equal(canUserUploadSticker({ user: member, channel: mkChannel({ stickerUploadPermission: 'admins_and_heads' }) }).allowed, false);
  assert.equal(canUserUploadSticker({ user: head, channel: mkChannel({ stickerUploadPermission: 'admins_and_heads' }) }).allowed, true);
  assert.equal(canUserUploadSticker({ user: head, channel: mkChannel({ stickerUploadPermission: 'admins_only' }) }).allowed, false);
  assert.equal(canUserUploadSticker({ user: member, channel: mkChannel({ stickerUploadPermission: 'all' }) }).allowed, true);
  assert.equal(canUserUploadSticker({ user: member, channel: mkChannel({ stickerUploadPermission: 'all', allowStickers: false }) }).allowed, false);
  assert.equal(canUserUploadSticker({ user: admin, channel: mkChannel({ allowStickers: false }) }).allowed, true);
});

test('isSafeStickerUrl and groupStickersByPack behave securely and accurately', () => {
  assert.equal(isSafeStickerUrl('/stickers/sagb-logo.svg'), true);
  assert.equal(isSafeStickerUrl('/api/stickers/file/abc-123.webp'), true);
  assert.equal(isSafeStickerUrl('https://cdn.sagb.agency/s.png'), true);
  assert.equal(isSafeStickerUrl('javascript:alert(1)'), false);
  assert.equal(isSafeStickerUrl('http://insecure.example.com/s.png'), false);

  const grouped = groupStickersByPack(BUILT_IN_STICKERS);
  assert.equal(grouped['sagb-brand'].length, 4);
  assert.equal(grouped.reactions.length, 4);
  assert.equal(grouped.campaigns.length, 4);
});
