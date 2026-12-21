import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatChannel, ChatMute, MemberProfile } from '../types/sagb';
import {
  canUserAccessChannel,
  canUserSendMessage,
  checkMessageRateLimit,
  computeSeenReceipts,
  containsUrl,
  isSafeMediaUrl,
  isUserMuted,
  resolveMentionRecipients,
} from './chat';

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

const generalChannel: ChatChannel = {
  id: 'general',
  name: 'عام',
  description: 'عام',
  departmentSlug: null,
  sendPermission: 'all',
  allowMedia: true,
  allowLinks: true,
  allowVoiceNotes: true,
  allowStickers: true,
  stickerUploadPermission: 'admins_and_heads',
  locked: false,
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'admin',
};

test('channel access gates department chats strictly by RBAC', () => {
  const admin = mkUser({ uid: 'a1', role: 'admin', departmentIds: [] });
  const ideasMember = mkUser({ uid: 'm1', departmentIds: ['ideas'] });
  const pending = mkUser({ uid: 'p1', approvalStatus: 'pending', departmentIds: [] });

  assert.equal(canUserAccessChannel(admin, 'management'), true);
  assert.equal(canUserAccessChannel(ideasMember, 'general'), true);
  assert.equal(canUserAccessChannel(ideasMember, 'ideas'), true);
  assert.equal(canUserAccessChannel(ideasMember, 'management'), false);
  assert.equal(canUserAccessChannel(pending, 'general'), false);
});

test('WhatsApp-style sendPermission, lock, mute, and content toggles enforce rules', () => {
  const member = mkUser({ uid: 'm1' });
  const head = mkUser({ uid: 'h1', role: 'head', headDepartmentIds: ['ideas'] });
  const admin = mkUser({ uid: 'a1', role: 'admin' });

  // Locked channel blocks member, allows admin
  assert.equal(
    canUserSendMessage({ user: member, channel: { ...generalChannel, locked: true } }).allowed,
    false
  );
  assert.equal(
    canUserSendMessage({ user: admin, channel: { ...generalChannel, locked: true } }).allowed,
    true
  );

  // admins_only announcements mode
  assert.equal(
    canUserSendMessage({ user: member, channel: { ...generalChannel, sendPermission: 'admins_only' } }).allowed,
    false
  );
  assert.equal(
    canUserSendMessage({ user: head, channel: { ...generalChannel, sendPermission: 'admins_only' } }).allowed,
    false
  );
  assert.equal(
    canUserSendMessage({ user: admin, channel: { ...generalChannel, sendPermission: 'admins_only' } }).allowed,
    true
  );

  // Links, media, voice toggles
  assert.equal(
    canUserSendMessage({
      user: member,
      channel: { ...generalChannel, allowLinks: false },
      text: 'راجع https://example.com',
    }).allowed,
    false
  );
  assert.equal(
    canUserSendMessage({
      user: member,
      channel: { ...generalChannel, allowMedia: false },
      messageType: 'media',
    }).allowed,
    false
  );
  assert.equal(
    canUserSendMessage({
      user: member,
      channel: { ...generalChannel, allowVoiceNotes: false },
      messageType: 'voice',
    }).allowed,
    false
  );

  // Temporary and permanent mute
  const permMute: ChatMute = {
    uid: 'm1',
    targetName: 'ريم',
    reason: 'مخالفة',
    mutedBy: 'a1',
    permanent: true,
    mutedUntil: null,
    createdAt: '2026-01-01T00:00:00Z',
  };
  assert.equal(isUserMuted(permMute, 1000), true);
  assert.equal(
    canUserSendMessage({ user: member, channel: generalChannel, mute: permMute }).allowed,
    false
  );

  const expiredMute: ChatMute = {
    ...permMute,
    permanent: false,
    mutedUntil: '2026-01-01T00:00:00Z',
  };
  assert.equal(isUserMuted(expiredMute, new Date('2026-02-01T00:00:00Z').getTime()), false);
});

test('rate limiter blocks bursts and rapid spam cleanly', () => {
  const now = 50_000;
  assert.equal(checkMessageRateLimit([now - 500], now).allowed, false);
  assert.equal(
    checkMessageRateLimit([now - 9000, now - 7000, now - 5000, now - 3500, now - 2000], now).allowed,
    false
  );
  assert.equal(checkMessageRateLimit([now - 5000, now - 2500], now).allowed, true);
});

test('URL safety and mention recipient resolution work accurately', () => {
  assert.equal(containsUrl('https://sagb.agency'), true);
  assert.equal(containsUrl('مرحباً بالجميع'), false);
  assert.equal(isSafeMediaUrl('https://cdn.example.com/img.png'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);

  const members = [
    mkUser({ uid: 'a1', displayName: 'فيصل العتيبي', role: 'admin' }),
    mkUser({ uid: 'h1', displayName: 'نورة القحطاني', role: 'head', headDepartmentIds: ['ideas'] }),
    mkUser({ uid: 'm1', displayName: 'ريم الشهري', departmentIds: ['ideas'] }),
  ];

  const byRole = resolveMentionRecipients({
    text: 'يرجى المراجعة @admin و @ريم',
    senderId: 'h1',
    members,
    channelId: 'ideas',
  });
  assert.deepEqual(byRole.sort(), ['a1', 'm1']);
});

test('computeSeenReceipts places each reader avatar under their latest seen message like Instagram', () => {
  const members = [
    mkUser({ uid: 'a1', displayName: 'قصي نبراوي', role: 'admin', photoURL: 'https://example.com/a1.jpg' }),
    mkUser({ uid: 'm1', displayName: 'ريم الشهري', photoURL: 'https://example.com/m1.jpg' }),
    mkUser({ uid: 'm2', displayName: 'سارة المنصور', photoURL: 'https://example.com/m2.jpg' }),
  ];

  const messages = [
    { id: 'msg1', authorId: 'a1', readBy: ['a1', 'm1', 'm2'], deleted: false },
    { id: 'msg2', authorId: 'a1', readBy: ['a1', 'm1'], deleted: false },
    { id: 'msg3', authorId: 'a1', readBy: ['a1', 'm1', 'm2'], deleted: true },
  ];

  const result = computeSeenReceipts({ messages, members, currentUserId: 'a1' });

  // Author is excluded from readers list; deleted msg is skipped
  assert.deepEqual(
    result.readersByMessage.msg1.map((r) => r.uid).sort(),
    ['m1', 'm2']
  );
  assert.equal(result.readersByMessage.msg3, undefined);

  // m2 stopped at msg1; m1 reached msg2; currentUser (a1) is not shown inline
  assert.deepEqual(
    result.inlineAvatarsByMessage.msg1.map((r) => r.uid),
    ['m2']
  );
  assert.deepEqual(
    result.inlineAvatarsByMessage.msg2.map((r) => r.uid),
    ['m1']
  );
  assert.equal(result.inlineAvatarsByMessage.msg3, undefined);
});
