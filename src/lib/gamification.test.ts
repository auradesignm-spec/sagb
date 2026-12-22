import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANALYTICS_REFRESH_COOLDOWN_MS,
  computeNextStreak,
  createDefaultEngagementConfig,
  createEmptyRollup,
  diffDateKeys,
  engagementConfigSchema,
  getMuscatDateKey,
  getMuscatMonthKey,
  getRemainingCooldownSec,
  isIdeaHallOfFame,
  markDailyVisitRecorded,
  memberQualifiesForBadge,
  normalizeEngagementConfig,
  normalizeMemberStats,
  normalizeRollup,
  shouldRecordDailyVisit,
  type StorageLike,
} from './gamification';
import type { MemberProfile } from '../types/sagb';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

test('getMuscatDateKey and getMuscatMonthKey format using Asia/Muscat (+04:00)', () => {
  // 2026-12-21T21:30:00Z is already 2026-12-22 01:30 in Asia/Muscat
  const d = new Date('2026-12-21T21:30:00.000Z');
  assert.equal(getMuscatDateKey(d), '2026-12-22');
  assert.equal(getMuscatMonthKey(d), '2026-12');
});

test('shouldRecordDailyVisit enforces max 1 write per user per day across tabs', () => {
  const storage = createMemoryStorage();

  // First login on a new day -> allowed
  assert.equal(
    shouldRecordDailyVisit({
      uid: 'u1',
      lastActiveDay: '2026-12-21',
      todayKey: '2026-12-22',
      storage,
    }),
    true
  );

  // Same day already recorded in profile -> blocked
  assert.equal(
    shouldRecordDailyVisit({
      uid: 'u1',
      lastActiveDay: '2026-12-22',
      todayKey: '2026-12-22',
      storage,
    }),
    false
  );

  // Second tab before profile state catches up -> blocked by localStorage
  markDailyVisitRecorded('u1', '2026-12-22', storage);
  assert.equal(
    shouldRecordDailyVisit({
      uid: 'u1',
      lastActiveDay: '2026-12-21',
      todayKey: '2026-12-22',
      storage,
    }),
    false
  );

  // Backwards date clock skew -> blocked
  assert.equal(
    shouldRecordDailyVisit({
      uid: 'u1',
      lastActiveDay: '2026-12-23',
      todayKey: '2026-12-22',
      storage,
    }),
    false
  );

  // Different user on same device -> allowed
  assert.equal(
    shouldRecordDailyVisit({
      uid: 'u2',
      lastActiveDay: undefined,
      todayKey: '2026-12-22',
      storage,
    }),
    true
  );
});

test('computeNextStreak handles first day, same day, consecutive day, and gaps', () => {
  assert.equal(diffDateKeys('2026-12-21', '2026-12-22'), 1);
  assert.equal(computeNextStreak(undefined, '2026-12-22', 0), 1);
  assert.equal(computeNextStreak('2026-12-22', '2026-12-22', 4), 4);
  assert.equal(computeNextStreak('2026-12-21', '2026-12-22', 4), 5);
  assert.equal(computeNextStreak('2026-12-19', '2026-12-22', 7), 1);
});

test('normalizeRollup and normalizeMemberStats coerce safely and block negative numbers', () => {
  const empty = createEmptyRollup('2026-12');
  assert.equal(empty.month, '2026-12');
  assert.equal(empty.ideasTotal, 0);

  const normalized = normalizeRollup('2026-12', {
    month: '2026-12',
    ideasTotal: 14.9,
    ideasByCategory: { marketing: 5, entertainment: -3, advertising: 2, educational: 'bad' },
    featuredTotal: 4,
    handoffsTotal: 2,
    tasksByStatus: { todo: 3, reviewing: 1, in_progress: 2, done: 7 },
    ratingsTotal: 20,
    ratingsSum: 176,
    commentsTotal: -1,
    activeVisitsTotal: 45,
  });
  assert.equal(normalized.ideasTotal, 14);
  assert.equal(normalized.ideasByCategory.marketing, 5);
  assert.equal(normalized.ideasByCategory.entertainment, 0);
  assert.equal(normalized.ideasByCategory.educational, 0);
  assert.equal(normalized.tasksByStatus.done, 7);
  assert.equal(normalized.commentsTotal, 0);

  const stats = normalizeMemberStats({ ideasCount: -5, visitDaysCount: 8.7, streakDays: 3 });
  assert.equal(stats.ideasCount, 0);
  assert.equal(stats.visitDaysCount, 8);
  assert.equal(stats.streakDays, 3);
});

test('engagementConfigSchema and normalizeEngagementConfig validate bounds and defaults', () => {
  const def = createDefaultEngagementConfig();
  assert.equal(def.hallOfFame.minRating, 9.0);
  assert.equal(def.hallOfFame.minVotes, 3);
  assert.equal(def.badges.length, 4);

  const ok = engagementConfigSchema.safeParse({
    challenge: def.challenge,
    hallOfFame: { minRating: 8.5, minVotes: 4 },
    badges: def.badges,
    seasonRewardLabel: 'يوم إجازة مرنة',
  });
  assert.equal(ok.success, true);

  const badRating = engagementConfigSchema.safeParse({
    challenge: def.challenge,
    hallOfFame: { minRating: 11, minVotes: 3 },
    badges: def.badges,
    seasonRewardLabel: '',
  });
  assert.equal(badRating.success, false);

  const clamped = normalizeEngagementConfig({
    hallOfFame: { minRating: 99, minVotes: -2 },
    challenge: { bonusPoints: 99999, isActive: true, title: 'اختبار' },
  });
  assert.equal(clamped.hallOfFame.minRating, 10);
  assert.equal(clamped.hallOfFame.minVotes, 1);
  assert.equal(clamped.challenge.bonusPoints, 1000);
  assert.equal(clamped.challenge.isActive, true);
});

test('isIdeaHallOfFame, memberQualifiesForBadge, and refresh cooldown behave accurately', () => {
  assert.equal(isIdeaHallOfFame({ ratingAvg: 9.2, ratingCount: 3 }, { minRating: 9, minVotes: 3 }), true);
  assert.equal(isIdeaHallOfFame({ ratingAvg: 9.5, ratingCount: 2 }, { minRating: 9, minVotes: 3 }), false);

  const member: MemberProfile = {
    uid: 'u1',
    displayName: 'أحمد',
    title: 'كاتب إبداعي',
    role: 'member',
    approvalStatus: 'approved',
    onboardingCompleted: true,
    onboardingStatus: 'approved',
    points: 200,
    departmentIds: ['ideas'],
    headDepartmentIds: [],
    writeDepartmentIds: ['ideas'],
    achievements: [],
    badgeIds: ['badge-plot-twist'],
    stats: {
      ideasCount: 6,
      commentsCount: 2,
      ratingsCount: 4,
      tasksCompleted: 1,
      visitDaysCount: 5,
      streakDays: 2,
    },
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-22T00:00:00Z',
  };

  const def = createDefaultEngagementConfig();
  const ideaMachine = def.badges.find((b) => b.id === 'badge-idea-machine')!;
  const critic = def.badges.find((b) => b.id === 'badge-constructive-critic')!;
  const plotTwist = def.badges.find((b) => b.id === 'badge-plot-twist')!;

  assert.equal(memberQualifiesForBadge(member, ideaMachine), true);
  assert.equal(memberQualifiesForBadge(member, critic), false);
  assert.equal(memberQualifiesForBadge(member, plotTwist), true);

  assert.equal(getRemainingCooldownSec(1000, 1000 + ANALYTICS_REFRESH_COOLDOWN_MS), 0);
  assert.equal(getRemainingCooldownSec(1000, 1000 + 25_000), 35);
});
