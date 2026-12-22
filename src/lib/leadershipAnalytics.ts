import type { AnalyticsRollup, IdeaCategoryId, MemberProfile } from '../types/sagb';
import { createEmptyMemberStats, getEngagementScore } from './gamification';

export type AnalyticsTimeRange = 'week' | 'month' | 'season';

export type TeamSortKey =
  | 'points'
  | 'ideas'
  | 'comments'
  | 'ratings'
  | 'tasks'
  | 'visits'
  | 'streak'
  | 'lastActive'
  | 'name';

export type SortDirection = 'asc' | 'desc';

export interface TrendInfo {
  delta: number;
  pct: number | null;
  direction: 'up' | 'down' | 'flat';
}

export interface LeadershipFallbackCounts {
  ideasTotal?: number;
  featuredTotal?: number;
  avgRating?: number;
  ratingsTotal?: number;
  ideasByCategory?: Partial<Record<IdeaCategoryId, number>>;
  tasksByStatus?: {
    todo?: number;
    reviewing?: number;
    in_progress?: number;
    done?: number;
  };
  pointsAwardedTotal?: number;
  handoffsTotal?: number;
  pendingLeaves?: number;
  approvedLeaves?: number;
  publishedReports?: number;
  openIncidents?: number;
  resolvedIncidents?: number;
  openMemberReports?: number;
  meetingsScheduled?: number;
}

export interface MergedExecutiveMetrics {
  ideasTotal: number;
  featuredTotal: number;
  avgRating: number;
  ratingsTotal: number;
  commentsTotal: number;
  ideasByCategory: Record<IdeaCategoryId, number>;
  handoffsTotal: number;
  tasksByStatus: {
    todo: number;
    reviewing: number;
    in_progress: number;
    done: number;
  };
  tasksTotal: number;
  completionRatePct: number;
  pointsAwardedTotal: number;
  activeVisitsTotal: number;
  pendingLeaves: number;
  approvedLeaves: number;
  publishedReports: number;
  openIncidents: number;
  resolvedIncidents: number;
  openMemberReports: number;
  meetingsScheduled: number;
  pendingActionsTotal: number;
}

export interface TeamSummaryStats {
  totalMembers: number;
  approvedMembers: number;
  activeThisWeek: number;
  totalVisitDays: number;
  totalMemberPoints: number;
}

/**
 * Returns the preceding 'YYYY-MM' key (e.g. '2026-01' -> '2025-12').
 */
export function getPreviousMonthKey(monthKey: string): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  let year = Number(m[1]);
  let month = Number(m[2]) - 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Computes trend delta and percentage change vs previous period.
 */
export function computeTrendDelta(current: number, previous: number): TrendInfo {
  const cur = Number.isFinite(current) ? current : 0;
  const prev = Number.isFinite(previous) ? previous : 0;
  const delta = Math.round((cur - prev) * 10) / 10;
  if (delta === 0) {
    return { delta: 0, pct: prev > 0 ? 0 : null, direction: 'flat' };
  }
  const pct = prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;
  return {
    delta,
    pct,
    direction: delta > 0 ? 'up' : 'down',
  };
}

export function computeCompletionRate(tasks: {
  todo: number;
  reviewing: number;
  in_progress: number;
  done: number;
}): number {
  const total = tasks.todo + tasks.reviewing + tasks.in_progress + tasks.done;
  if (total <= 0) return 0;
  return Math.round((tasks.done / total) * 100);
}

function safeNonNeg(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.round(val));
}

function pickHigherCounter(rollupVal: number, fallbackVal?: number): number {
  return Math.max(safeNonNeg(rollupVal), safeNonNeg(fallbackVal));
}

/**
 * Combines pre-aggregated `analytics_rollups/{YYYY-MM}` counters with accurate
 * one-time server aggregation fallbacks so existing Firestore documents never render as 0.
 */
export function mergeRollupWithFallbackCounts(params: {
  rollup: AnalyticsRollup;
  fallback: LeadershipFallbackCounts;
  memberVisitDaysSum: number;
  memberPointsSum: number;
  pendingJoinRequestsCount: number;
}): MergedExecutiveMetrics {
  const { rollup, fallback, memberVisitDaysSum, memberPointsSum, pendingJoinRequestsCount } = params;

  const ideasByCategory: Record<IdeaCategoryId, number> = {
    marketing: pickHigherCounter(rollup.ideasByCategory.marketing, fallback.ideasByCategory?.marketing),
    entertainment: pickHigherCounter(
      rollup.ideasByCategory.entertainment,
      fallback.ideasByCategory?.entertainment
    ),
    advertising: pickHigherCounter(
      rollup.ideasByCategory.advertising,
      fallback.ideasByCategory?.advertising
    ),
    educational: pickHigherCounter(
      rollup.ideasByCategory.educational,
      fallback.ideasByCategory?.educational
    ),
  };
  const catSum =
    ideasByCategory.marketing +
    ideasByCategory.entertainment +
    ideasByCategory.advertising +
    ideasByCategory.educational;

  const ideasTotal = Math.max(pickHigherCounter(rollup.ideasTotal, fallback.ideasTotal), catSum);
  const featuredTotal = pickHigherCounter(rollup.featuredTotal, fallback.featuredTotal);

  const rollupAvg =
    rollup.ratingsTotal > 0 ? Math.round((rollup.ratingsSum / rollup.ratingsTotal) * 10) / 10 : 0;
  const fallbackAvg =
    typeof fallback.avgRating === 'number' && Number.isFinite(fallback.avgRating) && fallback.avgRating > 0
      ? Math.round(fallback.avgRating * 10) / 10
      : 0;
  const avgRating = rollupAvg > 0 ? rollupAvg : fallbackAvg;
  const ratingsTotal = pickHigherCounter(rollup.ratingsTotal, fallback.ratingsTotal);
  const commentsTotal = safeNonNeg(rollup.commentsTotal);

  const tasksByStatus = {
    todo: pickHigherCounter(rollup.tasksByStatus.todo, fallback.tasksByStatus?.todo),
    reviewing: pickHigherCounter(rollup.tasksByStatus.reviewing, fallback.tasksByStatus?.reviewing),
    in_progress: pickHigherCounter(
      rollup.tasksByStatus.in_progress,
      fallback.tasksByStatus?.in_progress
    ),
    done: pickHigherCounter(rollup.tasksByStatus.done, fallback.tasksByStatus?.done),
  };
  const tasksTotal =
    tasksByStatus.todo + tasksByStatus.reviewing + tasksByStatus.in_progress + tasksByStatus.done;
  const completionRatePct = computeCompletionRate(tasksByStatus);

  const handoffsTotal = pickHigherCounter(rollup.handoffsTotal, fallback.handoffsTotal);

  const ledgerPoints = safeNonNeg(fallback.pointsAwardedTotal);
  const pointsAwardedTotal = ledgerPoints > 0 ? ledgerPoints : safeNonNeg(memberPointsSum);

  const activeVisitsTotal = Math.max(
    safeNonNeg(rollup.activeVisitsTotal),
    safeNonNeg(memberVisitDaysSum)
  );

  const pendingLeaves = safeNonNeg(fallback.pendingLeaves);
  const approvedLeaves = safeNonNeg(fallback.approvedLeaves);
  const publishedReports = safeNonNeg(fallback.publishedReports);
  const openIncidents = safeNonNeg(fallback.openIncidents);
  const resolvedIncidents = safeNonNeg(fallback.resolvedIncidents);
  const openMemberReports = safeNonNeg(fallback.openMemberReports);
  const meetingsScheduled = safeNonNeg(fallback.meetingsScheduled);
  const pendingActionsTotal =
    pendingLeaves + openIncidents + openMemberReports + safeNonNeg(pendingJoinRequestsCount);

  return {
    ideasTotal,
    featuredTotal,
    avgRating,
    ratingsTotal,
    commentsTotal,
    ideasByCategory,
    handoffsTotal,
    tasksByStatus,
    tasksTotal,
    completionRatePct,
    pointsAwardedTotal,
    activeVisitsTotal,
    pendingLeaves,
    approvedLeaves,
    publishedReports,
    openIncidents,
    resolvedIncidents,
    openMemberReports,
    meetingsScheduled,
    pendingActionsTotal,
  };
}

/**
 * Computes agency-wide team summary metrics from the already-loaded bounded members list.
 */
export function computeTeamSummaryStats(
  members: MemberProfile[],
  todayKey: string
): TeamSummaryStats {
  const todayMs = Date.parse(`${todayKey}T23:59:59+04:00`);
  const weekCutoffMs = todayMs - 7 * 86_400_000;

  let approvedMembers = 0;
  let activeThisWeek = 0;
  let totalVisitDays = 0;
  let totalMemberPoints = 0;

  for (const m of members) {
    if (m.approvalStatus === 'approved' || m.role === 'admin') {
      approvedMembers += 1;
    }
    if (m.lastActiveDay) {
      const ms = Date.parse(`${m.lastActiveDay}T12:00:00+04:00`);
      if (Number.isFinite(ms) && ms >= weekCutoffMs) {
        activeThisWeek += 1;
      }
    }
    totalVisitDays += safeNonNeg(m.stats?.visitDaysCount);
    if (typeof m.points === 'number' && Number.isFinite(m.points) && m.points > 0) {
      totalMemberPoints += Math.round(m.points);
    }
  }

  return {
    totalMembers: members.length,
    approvedMembers,
    activeThisWeek,
    totalVisitDays,
    totalMemberPoints,
  };
}

/**
 * Filters members by active time window while keeping graceful fallback
 * so the table always remains readable on low-activity portals.
 */
export function filterMembersByTimeRange(
  members: MemberProfile[],
  timeRange: AnalyticsTimeRange,
  todayKey: string
): { rows: MemberProfile[]; matchedWindow: boolean } {
  if (timeRange === 'season') {
    return { rows: members, matchedWindow: true };
  }
  const todayMs = Date.parse(`${todayKey}T23:59:59+04:00`);
  const days = timeRange === 'week' ? 7 : 30;
  const cutoffMs = todayMs - days * 86_400_000;

  const filtered = members.filter((m) => {
    if (!m.lastActiveDay) return false;
    const ms = Date.parse(`${m.lastActiveDay}T12:00:00+04:00`);
    return Number.isFinite(ms) && ms >= cutoffMs;
  });

  if (filtered.length > 0) {
    return { rows: filtered, matchedWindow: true };
  }
  return { rows: members, matchedWindow: false };
}

/**
 * Searches and sorts the team engagement table deterministically.
 */
export function searchAndSortMembers(
  members: MemberProfile[],
  searchQuery: string,
  sortKey: TeamSortKey,
  sortDir: SortDirection
): MemberProfile[] {
  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? members.filter(
        (m) =>
          m.displayName.toLowerCase().includes(q) ||
          m.title.toLowerCase().includes(q) ||
          m.role.toLowerCase().includes(q)
      )
    : members;

  const mul = sortDir === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    const sa = a.stats || createEmptyMemberStats();
    const sb = b.stats || createEmptyMemberStats();

    let cmp = 0;
    switch (sortKey) {
      case 'name':
        cmp = a.displayName.localeCompare(b.displayName, 'ar');
        break;
      case 'ideas':
        cmp = sa.ideasCount - sb.ideasCount;
        break;
      case 'comments':
        cmp = sa.commentsCount - sb.commentsCount;
        break;
      case 'ratings':
        cmp = sa.ratingsCount - sb.ratingsCount;
        break;
      case 'tasks':
        cmp = sa.tasksCompleted - sb.tasksCompleted;
        break;
      case 'visits':
        cmp = sa.visitDaysCount - sb.visitDaysCount;
        break;
      case 'streak':
        cmp = sa.streakDays - sb.streakDays;
        break;
      case 'lastActive': {
        const ta = a.lastActiveAt ? Date.parse(a.lastActiveAt) : a.lastActiveDay ? Date.parse(a.lastActiveDay) : 0;
        const tb = b.lastActiveAt ? Date.parse(b.lastActiveAt) : b.lastActiveDay ? Date.parse(b.lastActiveDay) : 0;
        cmp = (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
        break;
      }
      case 'points':
      default:
        cmp = a.points - b.points;
        break;
    }

    if (cmp !== 0) return cmp * mul;
    return getEngagementScore(b) - getEngagementScore(a) || b.points - a.points;
  });
}
