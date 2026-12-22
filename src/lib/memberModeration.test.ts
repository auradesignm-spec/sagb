import test from 'node:test';
import assert from 'node:assert/strict';
import {
  approvalStatusLabel,
  canModerateMember,
  computeSuspendedUntilIso,
  isMemberRestricted,
  isSuspensionActive,
  moderationReasonSchema,
} from './memberModeration';

test('computeSuspendedUntilIso handles timed and indefinite suspensions', () => {
  const base = Date.parse('2026-12-22T10:00:00.000Z');
  assert.equal(computeSuspendedUntilIso('24h', base), '2026-12-23T10:00:00.000Z');
  assert.equal(computeSuspendedUntilIso('7d', base), '2026-12-29T10:00:00.000Z');
  assert.equal(computeSuspendedUntilIso('indefinite', base), null);
});

test('isSuspensionActive respects expiry timestamp and indefinite nulls', () => {
  const now = Date.parse('2026-12-22T10:00:00.000Z');
  assert.equal(isSuspensionActive('suspended', null, now), true);
  assert.equal(isSuspensionActive('suspended', '2026-12-23T10:00:00.000Z', now), true);
  assert.equal(isSuspensionActive('suspended', '2026-12-21T10:00:00.000Z', now), false);
  assert.equal(isSuspensionActive('approved', '2026-12-23T10:00:00.000Z', now), false);
});

test('canModerateMember enforces admin-only, self-protection, and bootstrap admin protection', () => {
  const admin = { uid: 'admin-1', role: 'admin' as const, approvalStatus: 'approved' as const };
  const member = { uid: 'mem-1', role: 'member' as const, approvalStatus: 'approved' as const };

  assert.equal(canModerateMember(member, 'target-1', 'user@example.com').allowed, false);
  assert.equal(canModerateMember(admin, 'admin-1', 'other@example.com').allowed, false);
  assert.equal(canModerateMember(admin, 'target-2', 'auradesignm@gmail.com').allowed, false);
  assert.equal(canModerateMember(admin, 'target-3', 'ceosagb@gmail.com').allowed, false);
  assert.equal(
    canModerateMember(admin, 'target-4', 'mysteriousblackbearblake@gmail.com').allowed,
    false
  );
  assert.equal(canModerateMember(admin, 'target-5', 'regular@example.com').allowed, true);
});

test('isMemberRestricted and approvalStatusLabel handle suspended/banned states', () => {
  assert.equal(isMemberRestricted({ approvalStatus: 'suspended', role: 'member' }), true);
  assert.equal(isMemberRestricted({ approvalStatus: 'banned', role: 'member' }), true);
  assert.equal(isMemberRestricted({ approvalStatus: 'approved', role: 'member' }), false);
  assert.equal(approvalStatusLabel('suspended', 'ar'), 'موقوف مؤقتاً');
  assert.equal(approvalStatusLabel('banned', 'en'), 'Banned');
});

test('moderationReasonSchema rejects markup and overly long notes', () => {
  assert.equal(moderationReasonSchema.safeParse('مخالفة سياسة العمل').success, true);
  assert.equal(moderationReasonSchema.safeParse('<script>alert(1)</script>').success, false);
  assert.equal(moderationReasonSchema.safeParse('a'.repeat(401)).success, false);
});
