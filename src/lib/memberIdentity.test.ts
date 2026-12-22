import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMemberByUidMap,
  computeFlameTier,
  getMemberMaroonBadges,
  sliceBadgesWithOverflow,
} from './memberIdentity';
import type { MemberProfile } from '../types/sagb';

function makeMember(overrides: Partial<MemberProfile> = {}): MemberProfile {
  return {
    uid: 'user-a',
    displayName: 'Test Member',
    title: 'Designer',
    role: 'member',
    approvalStatus: 'approved',
    onboardingCompleted: true,
    onboardingStatus: 'approved',
    points: 0,
    departmentIds: [],
    headDepartmentIds: [],
    writeDepartmentIds: [],
    achievements: [],
    stats: {
      ideasCount: 0,
      commentsCount: 0,
      ratingsCount: 0,
      tasksCompleted: 0,
      visitDaysCount: 0,
      streakDays: 0,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('computeFlameTier scales cleanly from Tier 0 to Tier 3 using engagement score', () => {
  const t0 = computeFlameTier(makeMember({ points: 50 }));
  assert.equal(t0.tier, 0);
  assert.equal(t0.score, 5);

  const t1 = computeFlameTier(
    makeMember({
      points: 100, // 10
      stats: { ideasCount: 1, commentsCount: 0, ratingsCount: 0, tasksCompleted: 0, visitDaysCount: 1, streakDays: 2 }, // 10
    })
  );
  assert.equal(t1.tier, 1);
  assert.equal(t1.score, 20);
  assert.ok(t1.tooltipAr.includes('20'));
  assert.ok(t1.tooltipEn.includes('Tier 1'));

  const t2 = computeFlameTier(
    makeMember({
      points: 200, // 20
      stats: { ideasCount: 2, commentsCount: 2, ratingsCount: 3, tasksCompleted: 1, visitDaysCount: 5, streakDays: 4 }, // 20+6+6+8 = 40
    })
  );
  assert.equal(t2.tier, 2);
  assert.equal(t2.score, 60);

  const t3 = computeFlameTier(
    makeMember({
      points: 400, // 40
      stats: { ideasCount: 6, commentsCount: 4, ratingsCount: 5, tasksCompleted: 3, visitDaysCount: 10, streakDays: 7 }, // 60+12+10+24 = 106
    })
  );
  assert.equal(t3.tier, 3);
  assert.equal(t3.score, 146);
  assert.ok(t3.tooltipAr.includes('سلسلة 7 يوم'));
});

test('computeFlameTier and getMemberMaroonBadges have zero UID/name special-casing', () => {
  const sharedFields: Partial<MemberProfile> = {
    role: 'department_head',
    points: 250,
    assignedDepartments: ['ideas', 'planning'],
    permissions: { canExportPdf: true, canApproveLeaves: true },
    stats: { ideasCount: 4, commentsCount: 2, ratingsCount: 5, tasksCompleted: 2, visitDaysCount: 8, streakDays: 3 },
  };

  const memberOne = makeMember({ uid: 'uid-alpha', displayName: 'Alpha User', ...sharedFields });
  const memberTwo = makeMember({ uid: 'ceosagb-special', displayName: 'Admin One', ...sharedFields });

  assert.deepEqual(computeFlameTier(memberOne), computeFlameTier(memberTwo));
  assert.deepEqual(getMemberMaroonBadges(memberOne, 'ar'), getMemberMaroonBadges(memberTwo, 'ar'));
  assert.deepEqual(getMemberMaroonBadges(memberOne, 'en'), getMemberMaroonBadges(memberTwo, 'en'));
});

test('getMemberMaroonBadges derives role, departments, and permission overrides in both languages', () => {
  const member = makeMember({
    role: 'admin',
    departmentIds: ['ideas', 'management'],
    headDepartmentIds: ['ideas'],
    permissions: { canExportPdf: true, reports: 'edit', dm: true },
  });

  const arLabels = getMemberMaroonBadges(member, 'ar').map((b) => b.label);
  assert.ok(arLabels.includes('أدمن رئيسي'));
  assert.ok(arLabels.includes('مدير قسم'));
  assert.ok(arLabels.includes('الأفكار'));
  assert.ok(arLabels.includes('الإدارة'));
  assert.ok(arLabels.includes('تصدير PDF'));
  assert.ok(arLabels.includes('محرر تقارير'));

  const enLabels = getMemberMaroonBadges(member, 'en').map((b) => b.label);
  assert.ok(enLabels.includes('Primary Admin'));
  assert.ok(enLabels.includes('Dept Head'));
  assert.ok(enLabels.includes('Ideas'));
  assert.ok(enLabels.includes('PDF Export'));
});

test('sliceBadgesWithOverflow caps dense lists with exact +N overflow count and keeps full list when uncapped', () => {
  const sample = ['a', 'b', 'c', 'd', 'e'];

  const full = sliceBadgesWithOverflow(sample);
  assert.deepEqual(full.visible, sample);
  assert.equal(full.overflowCount, 0);

  const capped = sliceBadgesWithOverflow(sample, 2);
  assert.deepEqual(capped.visible, ['a', 'b']);
  assert.equal(capped.overflowCount, 3);
  assert.deepEqual(capped.overflowBadges, ['c', 'd', 'e']);

  const exact = sliceBadgesWithOverflow(sample, 5);
  assert.equal(exact.overflowCount, 0);
});

test('buildMemberByUidMap provides O(1) lookup without mutating input', () => {
  const list = [makeMember({ uid: 'm1' }), makeMember({ uid: 'm2' })];
  const map = buildMemberByUidMap(list);
  assert.equal(map.size, 2);
  assert.equal(map.get('m1')?.uid, 'm1');
  assert.equal(map.get('missing'), undefined);
});
