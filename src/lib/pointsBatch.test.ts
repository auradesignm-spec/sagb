import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBatchSubmitLabel,
  computeSelectAllVisible,
  dedupeTargetUserIds,
  extractPointsBatchTag,
  filterMembersForPoints,
  formatBatchAuditSummary,
  formatBatchFirestoreError,
  formatBatchPointsReason,
  formatSelectedMembersCount,
  POINTS_AUDIT_SUMMARY_MAX_LENGTH,
  POINTS_REASON_MAX_LENGTH,
} from './pointsBatch';
import { batchAwardPointsSchema } from './validation';

test('formatBatchPointsReason appends shared batch tag and enforces 400-char limit', () => {
  const shortResult = formatBatchPointsReason('  <تميّز> في حملة الصيف  ', 'ptsb_abc123');
  assert.equal(shortResult, 'تميّز في حملة الصيف [دفعة: ptsb_abc123]');
  assert.equal(extractPointsBatchTag(shortResult), 'ptsb_abc123');

  const longReason = 'أ'.repeat(450);
  const longResult = formatBatchPointsReason(longReason, 'ptsb_long99');
  assert.ok(longResult.length <= POINTS_REASON_MAX_LENGTH);
  assert.equal(extractPointsBatchTag(longResult), 'ptsb_long99');
});

test('formatBatchAuditSummary stays bounded and avoids duplicate batch tags', () => {
  const reasonWithTag = formatBatchPointsReason('مشاركة فعّالة', 'ptsb_1');
  const summary = formatBatchAuditSummary('+100', 'ptsb_1', reasonWithTag);
  assert.equal((summary.match(/ptsb_1/g) || []).length, 1);
  assert.ok(summary.length <= POINTS_AUDIT_SUMMARY_MAX_LENGTH);

  const veryLong = formatBatchAuditSummary('-500', 'ptsb_2', 'ب'.repeat(500));
  assert.ok(veryLong.length <= POINTS_AUDIT_SUMMARY_MAX_LENGTH);
});

test('Arabic and English member counters and dynamic submit labels format properly', () => {
  assert.equal(formatSelectedMembersCount(0, 'ar'), 'لم يتم تحديد أي عضو');
  assert.equal(formatSelectedMembersCount(1, 'ar'), 'تم تحديد عضو واحد');
  assert.equal(formatSelectedMembersCount(2, 'ar'), 'تم تحديد عضوين');
  assert.equal(formatSelectedMembersCount(5, 'ar'), 'تم تحديد 5 أعضاء');
  assert.equal(formatSelectedMembersCount(12, 'ar'), 'تم تحديد 12 عضواً');
  assert.equal(formatSelectedMembersCount(1, 'en'), '1 member selected');
  assert.equal(formatSelectedMembersCount(4, 'en'), '4 members selected');

  assert.equal(
    buildBatchSubmitLabel('add', 3, false, 'ar'),
    'اعتماد ومنح النقاط (3 أعضاء)'
  );
  assert.equal(
    buildBatchSubmitLabel('deduct', 2, false, 'ar'),
    'اعتماد وخصم النقاط (عضوان)'
  );
  assert.equal(buildBatchSubmitLabel('add', 3, true, 'ar'), 'جارٍ اعتماد الحركات...');
});

test('filterMembersForPoints matches Arabic normalized names, titles, and role labels', () => {
  const members = [
    { uid: 'u1', displayName: 'أحمد المحاربي', title: 'مصمم جرافيك', role: 'member' },
    { uid: 'u2', displayName: 'محمد بن سالم الغاوي', title: 'مدير التخطيط', role: 'department_head' },
    { uid: 'u3', displayName: 'Esraa Alsiyabi', title: 'Copywriter', role: 'admin' },
  ];
  const roleMap = (role: string) =>
    role === 'admin' ? 'أدمن' : role === 'department_head' ? 'مدير قسم' : 'عضو';

  assert.deepEqual(
    filterMembersForPoints(members, 'احمد', roleMap).map((m) => m.uid),
    ['u1']
  );
  assert.deepEqual(
    filterMembersForPoints(members, 'مدير قسم', roleMap).map((m) => m.uid),
    ['u2']
  );
  assert.deepEqual(
    filterMembersForPoints(members, 'esraa', roleMap).map((m) => m.uid),
    ['u3']
  );
});

test('dedupeTargetUserIds and computeSelectAllVisible preserve existing selection', () => {
  assert.deepEqual(dedupeTargetUserIds(['u1', ' u2 ', 'u1', '', 'u3']), ['u1', 'u2', 'u3']);
  assert.deepEqual(computeSelectAllVisible(['u1', 'u4'], ['u2', 'u1', 'u3']), [
    'u1',
    'u4',
    'u2',
    'u3',
  ]);
});

test('batchAwardPointsSchema validates member list, deduplicates IDs, and bounds points/reason', () => {
  const ok = batchAwardPointsSchema.safeParse({
    targetUserIds: ['u1', 'u2', 'u1'],
    delta: 150,
    category: 'إنجاز حملة',
    reason: 'إنجاز جماعي مميز للحملة',
  });
  assert.equal(ok.success, true);
  if (ok.success) {
    assert.deepEqual(ok.data.targetUserIds, ['u1', 'u2']);
  }

  assert.equal(
    batchAwardPointsSchema.safeParse({
      targetUserIds: [],
      delta: 100,
      category: 'إنجاز حملة',
      reason: 'سبب صالح',
    }).success,
    false
  );
  assert.equal(
    batchAwardPointsSchema.safeParse({
      targetUserIds: ['u1'],
      delta: 0,
      category: 'إنجاز حملة',
      reason: 'سبب صالح',
    }).success,
    false
  );
  assert.equal(
    batchAwardPointsSchema.safeParse({
      targetUserIds: ['u1'],
      delta: -5001,
      category: 'إنجاز حملة',
      reason: 'سبب صالح',
    }).success,
    false
  );
  assert.equal(
    batchAwardPointsSchema.safeParse({
      targetUserIds: ['u1'],
      delta: 100,
      category: 'إنجاز حملة',
      reason: 'لا',
    }).success,
    false
  );
});

test('formatBatchFirestoreError returns readable error messages', () => {
  assert.match(formatBatchFirestoreError({ code: 'permission-denied' }, 'ar'), /صلاحيات/);
  assert.match(formatBatchFirestoreError(new Error('target_missing'), 'ar'), /غير موجود/);
});
