import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AVATAR_ACCESSORIES,
  getAvatarAccessoryStorageKey,
  isValidAvatarAccessory,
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
