import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeInclusiveDaysCount,
  findOverlappingLeave,
  formatLeaveRange,
  leaveDecisionSchema,
  leaveRequestSchema,
  parseIsoCalendarDate,
  rangesOverlap,
} from './leaves.ts';

test('parseIsoCalendarDate accepts valid dates and rejects impossible dates', () => {
  assert.ok(parseIsoCalendarDate('2026-03-15') instanceof Date);
  assert.ok(parseIsoCalendarDate('2024-02-29') instanceof Date); // leap year
  assert.equal(parseIsoCalendarDate('2026-02-29'), null); // non-leap year
  assert.equal(parseIsoCalendarDate('2026-02-30'), null);
  assert.equal(parseIsoCalendarDate('15-03-2026'), null);
  assert.equal(parseIsoCalendarDate(''), null);
});

test('computeInclusiveDaysCount computes inclusive range accurately', () => {
  assert.equal(computeInclusiveDaysCount('2026-05-01', '2026-05-01'), 1);
  assert.equal(computeInclusiveDaysCount('2026-05-01', '2026-05-03'), 3);
  assert.equal(computeInclusiveDaysCount('2024-02-28', '2024-03-01'), 3);
  assert.equal(computeInclusiveDaysCount('2026-05-10', '2026-05-05'), null);
});

test('formatLeaveRange formats Arabic and English strings cleanly', () => {
  assert.equal(formatLeaveRange('2026-06-01', '2026-06-01', 1, 'ar'), 'من 2026-06-01 إلى 2026-06-01 (يوم واحد)');
  assert.equal(formatLeaveRange('2026-06-01', '2026-06-02', 2, 'ar'), 'من 2026-06-01 إلى 2026-06-02 (يومان)');
  assert.equal(formatLeaveRange('2026-06-01', '2026-06-05', 5, 'ar'), 'من 2026-06-01 إلى 2026-06-05 (5 أيام)');
  assert.equal(formatLeaveRange('2026-06-01', '2026-06-05', 5, 'en'), 'From 2026-06-01 to 2026-06-05 (5 days)');
});

test('rangesOverlap and findOverlappingLeave block pending/approved overlaps only', () => {
  assert.equal(rangesOverlap('2026-06-01', '2026-06-05', '2026-06-05', '2026-06-08'), true);
  assert.equal(rangesOverlap('2026-06-01', '2026-06-04', '2026-06-05', '2026-06-08'), false);

  const existing = [
    { id: 'l1', uid: 'u1', startDate: '2026-06-10', endDate: '2026-06-12', status: 'rejected' as const },
    { id: 'l2', uid: 'u1', startDate: '2026-06-20', endDate: '2026-06-22', status: 'pending' as const },
    { id: 'l3', uid: 'u2', startDate: '2026-06-15', endDate: '2026-06-18', status: 'approved' as const },
  ];

  // Rejected same range does NOT overlap
  assert.equal(findOverlappingLeave({ uid: 'u1', startDate: '2026-06-10', endDate: '2026-06-12' }, existing), null);
  // Different user's approved leave does NOT overlap
  assert.equal(findOverlappingLeave({ uid: 'u1', startDate: '2026-06-15', endDate: '2026-06-16' }, existing), null);
  // Own pending leave overlaps
  assert.equal(findOverlappingLeave({ uid: 'u1', startDate: '2026-06-22', endDate: '2026-06-25' }, existing)?.id, 'l2');
});

test('leaveRequestSchema enforces endDate >= startDate, bounds, and required reason', () => {
  const valid = leaveRequestSchema.safeParse({
    startDate: '2026-07-01',
    endDate: '2026-07-03',
    type: 'annual',
    reason: 'سفر عائلي مخطط مسبقاً',
    handoverNote: 'تسليم المهام لزميل القسم',
  });
  assert.equal(valid.success, true);

  const reversed = leaveRequestSchema.safeParse({
    startDate: '2026-07-05',
    endDate: '2026-07-02',
    type: 'sick',
    reason: 'مراجعة طبية',
  });
  assert.equal(reversed.success, false);

  const shortReason = leaveRequestSchema.safeParse({
    startDate: '2026-07-05',
    endDate: '2026-07-05',
    type: 'emergency',
    reason: 'لا',
  });
  assert.equal(shortReason.success, false);
});

test('leaveDecisionSchema accepts valid decisions and bounds adminNote', () => {
  assert.equal(leaveDecisionSchema.safeParse({ decision: 'approved', adminNote: 'بالتوفيق' }).success, true);
  assert.equal(leaveDecisionSchema.safeParse({ decision: 'rejected', adminNote: 'x'.repeat(401) }).success, false);
});
