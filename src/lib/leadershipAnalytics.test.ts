import assert from 'node:assert/strict';
import test from 'node:test';
import type { MemberProfile } from '../types/sagb.ts';
import { createEmptyRollup } from './gamification.ts';
import {
  computeCompletionRate,
  computeTeamSummaryStats,
  computeTrendDelta,
  filterMembersByTimeRange,
  getPreviousMonthKey,
  mergeRollupWithFallbackCounts,
  searchAndSortMembers,
} from './leadershipAnalytics.ts';

function mkMember(overrides: Partial<MemberProfile>): MemberProfile {
  return {
    uid: 'u1',
    displayName: 'أحمد العماني',
    title: 'عضو',
    role: 'member',
    approvalStatus: 'approved',
    onboardingCompleted: true,
    onboardingStatus: 'approved',
    points: 0,
    departmentIds: ['ideas'],
    headDepartmentIds: [],
    writeDepartmentIds: ['ideas'],
    achievements: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('getPreviousMonthKey rolls back cleanly across years', () => {
  assert.equal(getPreviousMonthKey('2026-12'), '2026-11');
  assert.equal(getPreviousMonthKey('2026-01'), '2025-12');
  assert.equal(getPreviousMonthKey('2026-03'), '2026-02');
});

test('computeTrendDelta returns accurate direction and percentage', () => {
  assert.deepEqual(computeTrendDelta(15, 10), { delta: 5, pct: 50, direction: 'up' });
  assert.deepEqual(computeTrendDelta(6, 12), { delta: -6, pct: -50, direction: 'down' });
  assert.deepEqual(computeTrendDelta(4, 4), { delta: 0, pct: 0, direction: 'flat' });
  assert.deepEqual(computeTrendDelta(5, 0), { delta: 5, pct: null, direction: 'up' });
});

test('mergeRollupWithFallbackCounts prevents zeroed KPIs when pre-existing docs exist', () => {
  const emptyRollup = createEmptyRollup('2026-12');
  const merged = mergeRollupWithFallbackCounts({
    rollup: emptyRollup,
    fallback: {
      ideasTotal: 14,
      featuredTotal: 3,
      avgRating: 8.6,
      ratingsTotal: 22,
      ideasByCategory: { marketing: 6, entertainment: 4, advertising: 2, educational: 2 },
      tasksByStatus: { todo: 2, reviewing: 1, in_progress: 2, done: 5 },
      pointsAwardedTotal: 0,
      handoffsTotal: 2,
      pendingLeaves: 1,
      approvedLeaves: 4,
      publishedReports: 2,
      openIncidents: 1,
      resolvedIncidents: 3,
      openMemberReports: 2,
      meetingsScheduled: 5,
    },
    memberVisitDaysSum: 38,
    memberPointsSum: 950,
    pendingJoinRequestsCount: 1,
  });

  assert.equal(merged.ideasTotal, 14);
  assert.equal(merged.featuredTotal, 3);
  assert.equal(merged.avgRating, 8.6);
  assert.equal(merged.tasksTotal, 10);
  assert.equal(merged.completionRatePct, 50);
  assert.equal(merged.pointsAwardedTotal, 950);
  assert.equal(merged.activeVisitsTotal, 38);
  assert.equal(merged.pendingActionsTotal, 5); // 1 leave + 1 incident + 2 member reports + 1 join request
});

test('computeCompletionRate handles empty task sets gracefully', () => {
  assert.equal(computeCompletionRate({ todo: 0, reviewing: 0, in_progress: 0, done: 0 }), 0);
  assert.equal(computeCompletionRate({ todo: 1, reviewing: 0, in_progress: 1, done: 2 }), 50);
});

test('computeTeamSummaryStats and filterMembersByTimeRange track active windows accurately', () => {
  const members = [
    mkMember({
      uid: 'a',
      displayName: 'قصي نبراوي',
      role: 'admin',
      points: 420,
      lastActiveDay: '2026-12-22',
      stats: { ideasCount: 5, commentsCount: 8, ratingsCount: 10, tasksCompleted: 3, visitDaysCount: 12, streakDays: 5 },
    }),
    mkMember({
      uid: 'b',
      displayName: 'سارة علي',
      approvalStatus: 'approved',
      points: 200,
      lastActiveDay: '2026-12-01',
      stats: { ideasCount: 2, commentsCount: 3, ratingsCount: 4, tasksCompleted: 1, visitDaysCount: 6, streakDays: 1 },
    }),
    mkMember({
      uid: 'c',
      displayName: 'عضو معلق',
      approvalStatus: 'pending',
      points: 0,
    }),
  ];

  const summary = computeTeamSummaryStats(members, '2026-12-22');
  assert.equal(summary.totalMembers, 3);
  assert.equal(summary.approvedMembers, 2);
  assert.equal(summary.activeThisWeek, 1);
  assert.equal(summary.totalVisitDays, 18);
  assert.equal(summary.totalMemberPoints, 620);

  const weekRes = filterMembersByTimeRange(members, 'week', '2026-12-22');
  assert.equal(weekRes.matchedWindow, true);
  assert.equal(weekRes.rows.length, 1);

  const sortedByIdeas = searchAndSortMembers(members, '', 'ideas', 'desc');
  assert.equal(sortedByIdeas[0].uid, 'a');
  const searched = searchAndSortMembers(members, 'سارة', 'points', 'desc');
  assert.equal(searched.length, 1);
  assert.equal(searched[0].uid, 'b');
});
