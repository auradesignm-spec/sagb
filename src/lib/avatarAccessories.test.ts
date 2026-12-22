import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AVATAR_ACCESSORIES,
  buildAvatarStoragePath,
  extractOwnStorageAvatarPath,
  getAvatarAccessoryStorageKey,
  isValidAvatarAccessory,
  resolveSafePreservedPhotoUrl,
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
});
