import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateMemberEligibility,
  extractEmailFromRecord,
  maskUidForLogs,
  normalizeValidEmail,
  resolveEligibleAnnouncementRecipients,
} from './announcementEligibility.ts';

test('normalizeValidEmail trims, lowercases, validates format, and rejects placeholders', () => {
  assert.equal(normalizeValidEmail('  User@SAGB.Agency  '), 'user@sagb.agency');
  assert.equal(normalizeValidEmail('no-email@pending.local'), '');
  assert.equal(normalizeValidEmail('bad-email'), '');
  assert.equal(normalizeValidEmail(''), '');
  assert.equal(normalizeValidEmail(null), '');
});

test('extractEmailFromRecord checks email first then falls back to userEmail', () => {
  assert.equal(
    extractEmailFromRecord({ email: 'First@Sagb.Agency', userEmail: 'second@sagb.agency' }),
    'first@sagb.agency'
  );
  assert.equal(
    extractEmailFromRecord({ email: 'no-email@pending.local', userEmail: '  Legacy@Sagb.Agency ' }),
    'legacy@sagb.agency'
  );
  assert.equal(
    extractEmailFromRecord({ userEmail: 'USER@DOMAIN.COM' }),
    'user@domain.com'
  );
  assert.equal(extractEmailFromRecord({ email: '   ' }), '');
});

test('evaluateMemberEligibility is legacy-tolerant and rejects only explicit exclusions', () => {
  // Legacy record missing approvalStatus, emailVerified, emailOptIn, emailNotifications
  assert.deepEqual(
    evaluateMemberEligibility({
      id: 'legacy_1',
      callerUid: 'admin_1',
      data: { role: 'member' },
    }),
    { eligible: true }
  );

  // Self excluded
  assert.deepEqual(
    evaluateMemberEligibility({
      id: 'admin_1',
      callerUid: 'admin_1',
      data: { role: 'admin', approvalStatus: 'approved' },
    }),
    { eligible: false, reason: 'self_excluded' }
  );

  // Explicit opt-out on member or privateInfo
  assert.deepEqual(
    evaluateMemberEligibility({
      id: 'opt_1',
      callerUid: 'admin_1',
      data: { approvalStatus: 'approved', emailOptIn: false },
    }),
    { eligible: false, reason: 'opted_out' }
  );
  assert.deepEqual(
    evaluateMemberEligibility({
      id: 'opt_2',
      callerUid: 'admin_1',
      data: { approvalStatus: 'approved' },
      privateInfo: { emailNotifications: false },
    }),
    { eligible: false, reason: 'opted_out' }
  );

  // Inactive / banned / suspended / deleted
  for (const data of [
    { approvalStatus: 'banned' },
    { approvalStatus: 'suspended' },
    { approvalStatus: 'rejected' },
    { status: 'inactive' },
    { active: false },
    { isActive: false },
    { disabled: true },
    { deleted: true },
  ]) {
    assert.deepEqual(
      evaluateMemberEligibility({ id: 'x', callerUid: 'admin_1', data }),
      { eligible: false, reason: 'inactive' }
    );
  }

  // Non-admin explicitly pending
  assert.deepEqual(
    evaluateMemberEligibility({
      id: 'pend_1',
      callerUid: 'admin_1',
      data: { role: 'member', approvalStatus: 'pending' },
    }),
    { eligible: false, reason: 'pending_approval' }
  );

  // Admin even without approvalStatus stays eligible
  assert.deepEqual(
    evaluateMemberEligibility({
      id: 'adm_2',
      callerUid: 'admin_1',
      data: { role: 'admin', approvalStatus: 'pending' },
    }),
    { eligible: true }
  );
});

test('resolveEligibleAnnouncementRecipients reports exact eligibleCount and exclusion diagnostics', async () => {
  const allMembers = [
    { id: 'caller_uid', data: { role: 'admin', approvalStatus: 'approved', email: 'me@sagb.agency' } },
    { id: 'legacy_ok', data: { role: 'member', userEmail: '  Legacy@Sagb.Agency ' } },
    { id: 'dup_ok', data: { role: 'member', approvalStatus: 'approved', email: 'legacy@sagb.agency' } },
    { id: 'private_ok', data: { role: 'member', approvalStatus: 'approved' } },
    { id: 'private_optout', data: { role: 'member', approvalStatus: 'approved' } },
    { id: 'inactive_u', data: { role: 'member', status: 'inactive', email: 'off@sagb.agency' } },
    { id: 'pending_u', data: { role: 'member', approvalStatus: 'pending', email: 'p@sagb.agency' } },
    { id: 'no_email_u', data: { role: 'member', approvalStatus: 'approved' } },
  ];

  const resolved = await resolveEligibleAnnouncementRecipients({
    allMembers,
    callerUid: 'caller_uid',
    resolveMemberMeta: async ({ id, data }) => {
      if (id === 'private_ok') return { email: 'private@sagb.agency' };
      if (id === 'private_optout') {
        return { email: 'opted@sagb.agency', privateInfo: { emailOptIn: false } };
      }
      return { email: extractEmailFromRecord(data) };
    },
  });

  assert.deepEqual(resolved.recipientEmails.sort(), ['legacy@sagb.agency', 'private@sagb.agency']);
  assert.equal(resolved.summary.totalRead, 8);
  assert.equal(resolved.summary.eligibleCount, 2);
  assert.deepEqual(resolved.summary.excludedCounts, {
    self_excluded: 1,
    inactive: 1,
    pending_approval: 1,
    opted_out: 1,
    missing_email: 1,
    duplicate_email: 1,
  });
  assert.deepEqual(resolved.diagnostics, {
    totalMembers: 8,
    withEmail: 3,
    excludedByStatus: 2,
    excludedByOptOut: 1,
    excludedSelf: 1,
    eligibleCount: 2,
  });
  assert.equal(extractEmailFromRecord({ contactEmail: ' Contact@Sagb.Agency ' }), 'contact@sagb.agency');
  assert.equal(extractEmailFromRecord({ memberEmail: ' Member@Sagb.Agency ' }), 'member@sagb.agency');
  assert.equal(extractEmailFromRecord({ googleEmail: ' Google@Sagb.Agency ' }), 'google@sagb.agency');
  assert.equal(extractEmailFromRecord({ contact: { email: '  NestedContact@Sagb.Agency ' } }), 'nestedcontact@sagb.agency');
  assert.equal(extractEmailFromRecord({ profile: { email: 'NestedProfile@Sagb.Agency' } }), 'nestedprofile@sagb.agency');
  assert.equal(extractEmailFromRecord({ contact: { email: 'no-email@pending.local' }, profile: { email: 'Fallback@Sagb.Agency' } }), 'fallback@sagb.agency');
  assert.equal(extractEmailFromRecord({ contact: ['bad@sagb.agency'], profile: null }), '');
  assert.equal(maskUidForLogs('abcdefghij'), 'abcd...ij');
});
