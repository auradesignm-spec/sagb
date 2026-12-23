import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  AVATAR_ACCESSORIES,
  AVATAR_ACCESSORY_ANCHORS,
  AVATAR_DATA_URL_MAX_BYTES,
  AVATAR_DATA_URL_MAX_CHARS,
  AVATAR_DATA_URL_MAX_DIM,
  buildAvatarStoragePath,
  clampAccessoryConfig,
  computeAccessoryPositionPercent,
  computeOffsetFromPointer,
  DEFAULT_ACCESSORY_CONFIG,
  estimateDataUrlBytes,
  extractOwnStorageAvatarPath,
  getAvatarAccessoryStorageKey,
  isSafeAccessoryUrl,
  isValidAccessoryConfig,
  isValidAvatarAccessory,
  isValidFirestoreAvatarDataUrl,
  resolveSafePreservedPhotoUrl,
  sanitizeStoredPhotoUrl,
  toCompactExternalPhotoUrl,
  withAvatarVersion,
} from './avatarAccessories.ts';

test('AVATAR_ACCESSORIES includes none, medal, necktie, and hair-clip', () => {
  const ids = AVATAR_ACCESSORIES.map((item) => item.id);
  assert.deepEqual(ids, ['none', 'medal', 'necktie', 'hair-clip']);
  for (const item of AVATAR_ACCESSORIES) {
    assert.ok(item.labelAr.length > 0 && item.labelEn.length > 0);
  }
});

test('isValidAvatarAccessory validates allowed values strictly', () => {
  assert.equal(isValidAvatarAccessory('none'), true);
  assert.equal(isValidAvatarAccessory('medal'), true);
  assert.equal(isValidAvatarAccessory('necktie'), true);
  assert.equal(isValidAvatarAccessory('hair-clip'), true);
  assert.equal(isValidAvatarAccessory('crown'), false);
  assert.equal(isValidAvatarAccessory(''), false);
  assert.equal(isValidAvatarAccessory(null), false);
});

test('getAvatarAccessoryStorageKey isolates preferences per uid', () => {
  assert.notEqual(getAvatarAccessoryStorageKey('userA'), getAvatarAccessoryStorageKey('userB'));
  assert.match(getAvatarAccessoryStorageKey('userA'), /userA$/);
});

test('buildAvatarStoragePath builds owner-scoped versioned paths and rejects invalid uids', () => {
  assert.equal(
    buildAvatarStoragePath('uid_123', 'jpg', 1734860000123),
    'avatars/uid_123/avatar_1734860000123.jpg'
  );
  assert.throws(() => buildAvatarStoragePath('../evil', 'jpg', 100));
  assert.throws(() => buildAvatarStoragePath('uid/nested', 'webp', 100));
});

test('extractOwnStorageAvatarPath matches only the owner Firebase Storage object path', () => {
  const ownUrl =
    'https://firebasestorage.googleapis.com/v0/b/coral-osprey-16shk.firebasestorage.app/o/avatars%2FuserA%2Favatar_123.jpg?alt=media&token=abc';
  assert.equal(extractOwnStorageAvatarPath(ownUrl, 'userA'), 'avatars/userA/avatar_123.jpg');
  assert.equal(extractOwnStorageAvatarPath(ownUrl, 'userB'), null);
  assert.equal(extractOwnStorageAvatarPath('https://evil.com/o/avatars%2FuserA%2Favatar_123.jpg', 'userA'), null);
});

test('withAvatarVersion appends or replaces v query param without breaking tokens or data URLs', () => {
  assert.equal(withAvatarVersion('', '2026-12-22T00:00:00Z'), undefined);
  assert.equal(withAvatarVersion('data:image/png;base64,abc', '2026-12-22T00:00:00Z'), 'data:image/png;base64,abc');
  assert.equal(
    withAvatarVersion('/api/avatars/file/abc.jpg', 1734860000),
    '/api/avatars/file/abc.jpg?v=1734860000'
  );
  const fbUrl =
    'https://firebasestorage.googleapis.com/v0/b/proj/o/avatars%2Fu%2Favatar_1.jpg?alt=media&token=tok';
  assert.equal(
    withAvatarVersion(fbUrl, 1734860999),
    'https://firebasestorage.googleapis.com/v0/b/proj/o/avatars%2Fu%2Favatar_1.jpg?alt=media&token=tok&v=1734860999'
  );
  assert.equal(
    withAvatarVersion('/api/avatars/file/abc.jpg?v=111', 222),
    '/api/avatars/file/abc.jpg?v=222'
  );
});

test('resolveSafePreservedPhotoUrl never wipes an existing photoURL unless explicitly removed', () => {
  assert.equal(resolveSafePreservedPhotoUrl('', 'https://example.com/a.jpg'), 'https://example.com/a.jpg');
  assert.equal(resolveSafePreservedPhotoUrl(null, 'https://example.com/a.jpg'), 'https://example.com/a.jpg');
  assert.equal(resolveSafePreservedPhotoUrl(undefined, 'https://example.com/a.jpg'), 'https://example.com/a.jpg');
  assert.equal(
    resolveSafePreservedPhotoUrl('https://example.com/new.jpg', 'https://example.com/old.jpg'),
    'https://example.com/new.jpg'
  );
  assert.equal(resolveSafePreservedPhotoUrl('', 'https://example.com/old.jpg', true), '');
  const dataUrl = `data:image/webp;base64,${'A'.repeat(4000)}`;
  assert.equal(resolveSafePreservedPhotoUrl('', dataUrl), dataUrl);
  assert.equal(resolveSafePreservedPhotoUrl('', dataUrl, true), '');
});

test('avatar compression limits match 192x192 and 65 KB budget', () => {
  assert.equal(AVATAR_DATA_URL_MAX_DIM, 192);
  assert.equal(AVATAR_DATA_URL_MAX_BYTES, 65 * 1024);
  assert.ok(AVATAR_DATA_URL_MAX_CHARS >= Math.ceil((AVATAR_DATA_URL_MAX_BYTES * 4) / 3) + 32);
  assert.ok(AVATAR_DATA_URL_MAX_CHARS <= 100_000);
});

test('estimateDataUrlBytes computes decoded byte size accurately', () => {
  assert.equal(estimateDataUrlBytes('data:image/webp;base64,AAAA'), 3);
  assert.equal(estimateDataUrlBytes('data:image/webp;base64,AAA='), 2);
  assert.equal(estimateDataUrlBytes('data:image/webp;base64,AA=='), 1);
  assert.equal(estimateDataUrlBytes('invalid'), 0);
});

test('isValidFirestoreAvatarDataUrl accepts compact WebP/JPEG/PNG and rejects SVG/oversized/malformed', () => {
  const validWebp = `data:image/webp;base64,${'A'.repeat(2000)}`;
  const validJpeg = `data:image/jpeg;base64,${'B'.repeat(2000)}`;
  const validPng = `data:image/png;base64,${'C'.repeat(2000)}`;
  const oversized = `data:image/webp;base64,${'A'.repeat(92_000)}`;
  const svg = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
  const gif = `data:image/gif;base64,${'A'.repeat(200)}`;
  const scriptLike = 'data:image/webp;base64,AAAA<script>';

  assert.equal(isValidFirestoreAvatarDataUrl(validWebp), true);
  assert.equal(isValidFirestoreAvatarDataUrl(validJpeg), true);
  assert.equal(isValidFirestoreAvatarDataUrl(validPng), true);
  assert.equal(isValidFirestoreAvatarDataUrl(oversized), false);
  assert.equal(isValidFirestoreAvatarDataUrl(svg), false);
  assert.equal(isValidFirestoreAvatarDataUrl(gif), false);
  assert.equal(isValidFirestoreAvatarDataUrl(scriptLike), false);
  assert.equal(isValidFirestoreAvatarDataUrl('https://example.com/a.jpg'), false);
});

test('sanitizeStoredPhotoUrl preserves full valid data URL without truncating at 1000 chars', () => {
  const longValidWebp = `data:image/webp;base64,${'A'.repeat(12_000)}`;
  assert.equal(sanitizeStoredPhotoUrl(longValidWebp), longValidWebp);
  assert.equal(sanitizeStoredPhotoUrl('https://example.com/avatar.jpg'), 'https://example.com/avatar.jpg');
  assert.equal(sanitizeStoredPhotoUrl('/assets/avatar.png'), '/assets/avatar.png');
  assert.equal(sanitizeStoredPhotoUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeStoredPhotoUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
});

test('toCompactExternalPhotoUrl excludes data URLs from secondary denormalized docs', () => {
  const longValidWebp = `data:image/webp;base64,${'A'.repeat(4000)}`;
  assert.equal(toCompactExternalPhotoUrl(longValidWebp), '');
  assert.equal(toCompactExternalPhotoUrl('blob:https://app.local/123'), '');
  assert.equal(toCompactExternalPhotoUrl('https://example.com/avatar.jpg'), 'https://example.com/avatar.jpg');
  assert.equal(toCompactExternalPhotoUrl(`https://example.com/${'a'.repeat(600)}`, 500), '');
});

test('AVATAR_ACCESSORY_ANCHORS exposes all 9 preset positions', () => {
  assert.deepEqual(
    AVATAR_ACCESSORY_ANCHORS.map((a) => a.id),
    ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right']
  );
});

test('clampAccessoryConfig and isValidAccessoryConfig enforce safe bounds', () => {
  assert.equal(isValidAccessoryConfig(DEFAULT_ACCESSORY_CONFIG), true);
  assert.equal(
    isValidAccessoryConfig({ anchor: 'center', offsetX: 0, offsetY: 0, scale: 1, rotation: 0 }),
    true
  );
  assert.equal(
    isValidAccessoryConfig({ anchor: 'center', offsetX: 90, offsetY: 0, scale: 1, rotation: 0 }),
    false
  );
  assert.equal(
    isValidAccessoryConfig({ anchor: 'center', offsetX: 0, offsetY: 0, scale: 3.5, rotation: 0 }),
    false
  );
  assert.equal(
    isValidAccessoryConfig({ anchor: 'invalid' as never, offsetX: 0, offsetY: 0, scale: 1, rotation: 0 }),
    false
  );

  const clamped = clampAccessoryConfig({
    anchor: 'bottom-left',
    offsetX: 120,
    offsetY: -80,
    scale: 5,
    rotation: 270,
  });
  assert.deepEqual(clamped, {
    anchor: 'bottom-left',
    offsetX: 50,
    offsetY: -50,
    scale: 2,
    rotation: 180,
  });
});

test('computeAccessoryPositionPercent and computeOffsetFromPointer are scale-invariant', () => {
  const pos = computeAccessoryPositionPercent({
    anchor: 'center',
    offsetX: 10,
    offsetY: -15,
    scale: 1,
    rotation: 12,
  });
  assert.equal(pos.leftPct, 60);
  assert.equal(pos.topPct, 35);
  assert.equal(pos.widthPct, 60);
  assert.equal(pos.transform, 'translate(-50%, -50%) rotate(12deg)');

  const offSmall = computeOffsetFromPointer('center', 24, 16, 40, 40);
  const offLarge = computeOffsetFromPointer('center', 60, 40, 100, 100);
  assert.deepEqual(offSmall, offLarge);
  assert.deepEqual(offSmall, { offsetX: 10, offsetY: -10 });
});

test('isSafeAccessoryUrl accepts server path, https, and compact transparent PNG/WebP data URLs', () => {
  assert.equal(isSafeAccessoryUrl('/api/accessories/file/12345678-abcd-ef01-2345-6789abcdef01.png'), true);
  assert.equal(isSafeAccessoryUrl('/api/accessories/file/12345678-abcd-ef01-2345-6789abcdef01.webp'), true);
  assert.equal(isSafeAccessoryUrl('https://cdn.example.com/hat.png'), true);
  assert.equal(isSafeAccessoryUrl(`data:image/png;base64,${'A'.repeat(2000)}`), true);
  assert.equal(isSafeAccessoryUrl(`data:image/webp;base64,${'A'.repeat(2000)}`), true);
  assert.equal(isSafeAccessoryUrl(`data:image/png;base64,${'A'.repeat(370_000)}`), false);
  assert.equal(isSafeAccessoryUrl(`data:image/jpeg;base64,${'A'.repeat(2000)}`), false);
  assert.equal(isSafeAccessoryUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), false);
  assert.equal(isSafeAccessoryUrl('http://insecure.example.com/hat.png'), false);
  assert.equal(isSafeAccessoryUrl('javascript:alert(1)'), false);
});

test('firestore.rules validates avatar data URLs, custom avatar_accessories, and positioning while locking privileged fields', () => {
  const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /data:image\/\(webp\|jpeg\|png\);base64,\[A-Za-z0-9\+\/=\]\+\$/);
  assert.match(rules, /data:image\/\(png\|webp\);base64,\[A-Za-z0-9\+\/=\]\+\$/);
  assert.match(rules, /data\.photoURL\.size\(\)\s*<=\s*100000/);
  assert.match(rules, /data\.avatarAccessory in \['none', 'medal', 'necktie', 'hair-clip'\]/);
  assert.match(rules, /match \/avatar_accessories\/\{accessoryId\}/);
  assert.match(rules, /function isValidAccessoryConfig\(/);
  assert.match(rules, /function isValidMemberAvatarAndAccessoryFastPath\(uid\)/);
  assert.match(rules, /function isValidMemberAvatarAccessory\(/);
  assert.match(
    rules,
    /affectedKeys\(\)\.hasOnly\(\['displayName', 'title', 'photoURL', 'photoUpdatedAt', 'avatarAccessory', 'avatarAccessoryId', 'avatarAccessoryConfig', 'onboardingCompleted', 'onboardingStatus', 'requestedDepartmentId', 'secondaryDepartmentId', 'updatedAt'\]\)/
  );
  // Site branding remains strictly admin-only
  assert.match(rules, /settingId == 'branding'/);
  // Privileged fields remain strictly locked on self-updates
  assert.match(rules, /incoming\(\)\.role == existing\(\)\.role/);
  assert.match(rules, /incoming\(\)\.points == existing\(\)\.points/);
  assert.match(rules, /incoming\(\)\.assignedDepartments == existing\(\)\.assignedDepartments/);
  assert.match(rules, /incoming\(\)\.permissions == existing\(\)\.permissions/);
});

