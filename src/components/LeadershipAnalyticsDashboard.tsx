import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  Flame,
  Lightbulb,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import {
  average,
  collection,
  doc,
  getAggregateFromServer,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  sum,
  where,
} from 'firebase/firestore';
import { IDEA_CATEGORIES } from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import {
  ANALYTICS_REFRESH_COOLDOWN_MS,
  createEmptyMemberStats,
  createEmptyRollup,
  getMuscatDateKey,
  getMuscatMonthKey,
  getRemainingCooldownSec,
  normalizeMemberStats,
  normalizeRollup,
} from '../lib/gamification';
import { formatMuscatDateTime } from '../lib/governance';
import { pickText, tierLabel, useLang } from '../lib/i18n';
import { loadIdeaHandoffSnapshots } from '../lib/ideaHandoffs';
import {
  computeTeamSummaryStats,
  computeTrendDelta,
  filterMembersByTimeRange,
  getPreviousMonthKey,
  mergeRollupWithFallbackCounts,
  searchAndSortMembers,
  type AnalyticsTimeRange,
  type LeadershipFallbackCounts,
  type SortDirection,
  type TeamSortKey,
  type TrendInfo,
} from '../lib/leadershipAnalytics';
import { computeFlameTier } from '../lib/memberIdentity';
import { trackRead } from '../lib/quotaTelemetry';
import { calculateTier } from '../lib/rbac';
import type { AnalyticsRollup, AppRoute, MemberProfile } from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';

interface SessionAnalyticsCache {
  monthKey: string;
  rollup: AnalyticsRollup;
  prevRollup: AnalyticsRollup;
  fallback: LeadershipFallbackCounts;
  members: MemberProfile[];
  loadedAtMs: number;
}

// Module-level session cache so navigating away and back never re-reads Firestore within cooldown.
let sessionCache: SessionAnalyticsCache | null = null;

const CATEGORY_BAR_CLASSES: Record<string, string> = {
  marketing: 'bg-[#5A0A0E]',
  entertainment: 'bg-[#8F1219]',
  advertising: 'bg-zinc-600',
  educational: 'bg-emerald-600',
};

const TASK_BAR_CLASSES: Record<string, string> = {
  todo: 'bg-zinc-500',
  reviewing: 'bg-amber-600',
  in_progress: 'bg-[#8F1219]',
  done: 'bg-emerald-600',
};

function mapMemberSnapshot(id: string, data: Record<string, unknown>): MemberProfile {
  return {
    uid: String(data.uid || id),
    displayName: String(data.displayName || 'عضو ساجب'),
    title: String(data.title || 'عضو الفريق'),
    photoURL: typeof data.photoURL === 'string' && data.photoURL.trim() ? data.photoURL.trim() : undefined,
    photoUpdatedAt:
      data.photoUpdatedAt &&
      typeof (data.photoUpdatedAt as { toDate?: () => Date }).toDate === 'function'
        ? (data.photoUpdatedAt as { toDate: () => Date }).toDate().toISOString()
        : typeof data.photoUpdatedAt === 'string'
        ? data.photoUpdatedAt
        : undefined,
    role: (data.role as MemberProfile['role']) || 'member',
    approvalStatus: (data.approvalStatus as MemberProfile['approvalStatus']) || 'pending',
    onboardingCompleted: Boolean(data.onboardingCompleted),
    onboardingStatus: (data.onboardingStatus as MemberProfile['onboardingStatus']) || 'approved',
    points: typeof data.points === 'number' && Number.isFinite(data.points) ? data.points : 0,
    departmentIds: Array.isArray(data.departmentIds)
      ? (data.departmentIds as MemberProfile['departmentIds'])
      : [],
    assignedDepartments: Array.isArray(data.assignedDepartments)
      ? (data.assignedDepartments as MemberProfile['assignedDepartments'])
      : undefined,
    headDepartmentIds: Array.isArray(data.headDepartmentIds)
      ? (data.headDepartmentIds as MemberProfile['headDepartmentIds'])
      : [],
    writeDepartmentIds: Array.isArray(data.writeDepartmentIds)
      ? (data.writeDepartmentIds as MemberProfile['writeDepartmentIds'])
      : [],
    achievements: [],
    badgeIds: Array.isArray(data.badgeIds)
      ? data.badgeIds.filter((b): b is string => typeof b === 'string')
      : [],
    stats: normalizeMemberStats(data.stats),
    lastActiveDay: typeof data.lastActiveDay === 'string' ? data.lastActiveDay : undefined,
    lastActiveAt:
      data.lastActiveAt &&
      typeof (data.lastActiveAt as { toDate?: () => Date }).toDate === 'function'
        ? (data.lastActiveAt as { toDate: () => Date }).toDate().toISOString()
        : typeof data.lastActiveAt === 'string'
        ? data.lastActiveAt
        : undefined,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function settledCount(res: PromiseSettledResult<{ data: () => { count: number } }>): number | undefined {
  return res.status === 'fulfilled' ? res.value.data().count : undefined;
}

const TrendBadge: React.FC<{ trend: TrendInfo; vsLabel: string }> = ({ trend, vsLabel }) => {
  if (trend.direction === 'flat') {
    return (
      <span className="text-[11px] font-semibold text-[var(--text)] opacity-55">
        — {vsLabel}
      </span>
    );
  }
  const isUp = trend.direction === 'up';
  const Icon = isUp ? ArrowUp : ArrowDown;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-extrabold font-mono tabular-nums ${
        isUp ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#6E0C12] dark:text-red-400'
      }`}
      title={vsLabel}
    >
      <Icon className="w-3 h-3" />
      <span>{trend.pct !== null ? `${Math.abs(trend.pct)}%` : Math.abs(trend.delta)}</span>
    </span>
  );
};

export const LeadershipAnalyticsDashboard: React.FC = () => {
  const {
    currentUser,
    members: contextMembers,
    pointsLedger,
    pendingRequestsCount,
    sessionMode,
    showToast,
    setActiveRoute,
  } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const monthKey = getMuscatMonthKey();
  const prevMonthKey = getPreviousMonthKey(monthKey);
  const todayKey = getMuscatDateKey();

  const cachedForMonth = sessionCache && sessionCache.monthKey === monthKey ? sessionCache : null;

  const [timeRange, setTimeRange] = useState<AnalyticsTimeRange>('month');
  const [rollup, setRollup] = useState<AnalyticsRollup>(
    () => cachedForMonth?.rollup || createEmptyRollup(monthKey)
  );
  const [prevRollup, setPrevRollup] = useState<AnalyticsRollup>(
    () => cachedForMonth?.prevRollup || createEmptyRollup(prevMonthKey)
  );
  const [fallback, setFallback] = useState<LeadershipFallbackCounts>(
    () => cachedForMonth?.fallback || {}
  );
  const [membersSnapshot, setMembersSnapshot] = useState<MemberProfile[]>(
    () => (cachedForMonth?.members.length ? cachedForMonth.members : contextMembers)
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [lastLoadedAtMs, setLastLoadedAtMs] = useState<number>(() => cachedForMonth?.loadedAtMs || 0);
  const [cooldownLeftSec, setCooldownLeftSec] = useState<number>(() =>
    cachedForMonth
      ? getRemainingCooldownSec(cachedForMonth.loadedAtMs, Date.now(), ANALYTICS_REFRESH_COOLDOWN_MS)
      : 0
  );

  // Team table search & sort controls
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<TeamSortKey>('points');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');
  const fetchedOnceRef = useRef(false);

  // Keep local snapshot in sync when context members update (e.g., avatar/points change)
  useEffect(() => {
    if (contextMembers.length > 0 && lastLoadedAtMs === 0) {
      setMembersSnapshot(contextMembers);
    } else if (contextMembers.length > 0) {
      setMembersSnapshot((prev) => {
        if (prev.length === 0) return contextMembers;
        const ctxByUid = new Map(contextMembers.map((m) => [m.uid, m]));
        return prev.map((m) => {
          const fresh = ctxByUid.get(m.uid);
          if (!fresh) return m;
          return {
            ...m,
            photoURL: fresh.photoURL || m.photoURL,
            photoUpdatedAt: fresh.photoUpdatedAt || m.photoUpdatedAt,
            points: fresh.points,
            role: fresh.role,
            departmentIds: fresh.departmentIds,
            assignedDepartments: fresh.assignedDepartments,
            headDepartmentIds: fresh.headDepartmentIds,
            permissions: fresh.permissions,
          };
        });
      });
    }
  }, [contextMembers, lastLoadedAtMs]);

  const fetchDashboardMetrics = useCallback(
    async (isManual = false) => {
      if (sessionMode !== 'firebase') return;
      const nowMs = Date.now();
      if (isManual) {
        const rem = getRemainingCooldownSec(lastLoadedAtMs, nowMs, ANALYTICS_REFRESH_COOLDOWN_MS);
        if (rem > 0) {
          showToast(
            pickText(
              lang,
              `يرجى الانتظار ${rem} ثانية قبل تحديث الإحصائيات مجدداً لحماية حصة القراءة.`,
              `Please wait ${rem}s before refreshing analytics to protect read quotas.`
            ),
            'info'
          );
          return;
        }
      }

      setLoading(true);
      setError('');
      try {
        // ZERO-WASTE read batch: 2 rollup docs + 1 bounded members query (limit 50)
        // ZERO raw getDocs on ideas/comments/ratings/sessions & ZERO onSnapshot listeners.
        const [curRollupSnap, prevRollupSnap, membersSnap] = await Promise.all([
          getDoc(doc(db, 'analytics_rollups', monthKey)),
          getDoc(doc(db, 'analytics_rollups', prevMonthKey)),
          getDocs(query(collection(db, 'members'), limit(50))),
        ]);

        const nextRollup = curRollupSnap.exists()
          ? normalizeRollup(monthKey, curRollupSnap.data())
          : createEmptyRollup(monthKey);
        const nextPrevRollup = prevRollupSnap.exists()
          ? normalizeRollup(prevMonthKey, prevRollupSnap.data())
          : createEmptyRollup(prevMonthKey);

        const nextMembers = membersSnap.docs.map((d) =>
          mapMemberSnapshot(d.id, d.data() as Record<string, unknown>)
        );

        // One-time server-side aggregation fallback using getCountFromServer / getAggregateFromServer
        // so existing Firestore documents ALWAYS show real non-zero numbers even if rollups weren't seeded.
        const cachedHandoffs = loadIdeaHandoffSnapshots();
        const aggResults = await Promise.allSettled([
          getCountFromServer(collection(db, 'ideas')),
          getCountFromServer(query(collection(db, 'ideas'), where('isFeatured', '==', true))),
          getCountFromServer(query(collection(db, 'ideas'), where('category', '==', 'marketing'))),
          getCountFromServer(query(collection(db, 'ideas'), where('category', '==', 'entertainment'))),
          getCountFromServer(query(collection(db, 'ideas'), where('category', '==', 'advertising'))),
          getCountFromServer(query(collection(db, 'ideas'), where('category', '==', 'educational'))),
          getAggregateFromServer(query(collection(db, 'ideas'), where('ratingCount', '>', 0)), {
            avgScore: average('ratingAvg'),
            totalVotes: sum('ratingCount'),
          }),
          getCountFromServer(query(collection(db, 'tasks'), where('status', '==', 'todo'))),
          getCountFromServer(query(collection(db, 'tasks'), where('status', '==', 'in_progress'))),
          getCountFromServer(query(collection(db, 'tasks'), where('status', '==', 'done'))),
          getAggregateFromServer(query(collection(db, 'points_ledger'), where('delta', '>', 0)), {
            totalAwarded: sum('delta'),
          }),
          getCountFromServer(query(collection(db, 'leave_requests'), where('status', '==', 'pending'))),
          getCountFromServer(query(collection(db, 'leave_requests'), where('status', '==', 'approved'))),
          getCountFromServer(query(collection(db, 'admin_reports'), where('status', '==', 'published'))),
          getCountFromServer(query(collection(db, 'admin_incidents'), where('status', '==', 'open'))),
          getCountFromServer(query(collection(db, 'admin_incidents'), where('status', '==', 'resolved'))),
          getCountFromServer(query(collection(db, 'member_reports'), where('status', '==', 'new'))),
          getCountFromServer(query(collection(db, 'member_reports'), where('status', '==', 'reviewing'))),
          getCountFromServer(query(collection(db, 'events'), where('type', '==', 'meeting'))),
        ]);

        const ideasAggRes = aggResults[6];
        const ideasAvgVal =
          ideasAggRes.status === 'fulfilled' && typeof ideasAggRes.value.data().avgScore === 'number'
            ? Number(ideasAggRes.value.data().avgScore)
            : undefined;
        const ideasVotesVal =
          ideasAggRes.status === 'fulfilled' && typeof ideasAggRes.value.data().totalVotes === 'number'
            ? Number(ideasAggRes.value.data().totalVotes)
            : undefined;

        const ledgerAggRes = aggResults[10];
        const ledgerSumVal =
          ledgerAggRes.status === 'fulfilled' &&
          typeof ledgerAggRes.value.data().totalAwarded === 'number'
            ? Number(ledgerAggRes.value.data().totalAwarded)
            : undefined;

        const newMemberReportCount = settledCount(aggResults[16] as PromiseSettledResult<{ data: () => { count: number } }>) || 0;
        const revMemberReportCount = settledCount(aggResults[17] as PromiseSettledResult<{ data: () => { count: number } }>) || 0;

        const nextFallback: LeadershipFallbackCounts = {
          ideasTotal: settledCount(aggResults[0] as PromiseSettledResult<{ data: () => { count: number } }>),
          featuredTotal: settledCount(aggResults[1] as PromiseSettledResult<{ data: () => { count: number } }>),
          ideasByCategory: {
            marketing: settledCount(aggResults[2] as PromiseSettledResult<{ data: () => { count: number } }>),
            entertainment: settledCount(aggResults[3] as PromiseSettledResult<{ data: () => { count: number } }>),
            advertising: settledCount(aggResults[4] as PromiseSettledResult<{ data: () => { count: number } }>),
            educational: settledCount(aggResults[5] as PromiseSettledResult<{ data: () => { count: number } }>),
          },
          avgRating: ideasAvgVal,
          ratingsTotal: ideasVotesVal,
          tasksByStatus: {
            todo: settledCount(aggResults[7] as PromiseSettledResult<{ data: () => { count: number } }>),
            in_progress: settledCount(aggResults[8] as PromiseSettledResult<{ data: () => { count: number } }>),
            done: settledCount(aggResults[9] as PromiseSettledResult<{ data: () => { count: number } }>),
          },
          pointsAwardedTotal: ledgerSumVal,
          handoffsTotal: cachedHandoffs.length,
          pendingLeaves: settledCount(aggResults[11] as PromiseSettledResult<{ data: () => { count: number } }>),
          approvedLeaves: settledCount(aggResults[12] as PromiseSettledResult<{ data: () => { count: number } }>),
          publishedReports: settledCount(aggResults[13] as PromiseSettledResult<{ data: () => { count: number } }>),
          openIncidents: settledCount(aggResults[14] as PromiseSettledResult<{ data: () => { count: number } }>),
          resolvedIncidents: settledCount(aggResults[15] as PromiseSettledResult<{ data: () => { count: number } }>),
          openMemberReports: newMemberReportCount + revMemberReportCount,
          meetingsScheduled: settledCount(aggResults[18] as PromiseSettledResult<{ data: () => { count: number } }>),
        };

        // Track minimal read estimate (2 rollups + members + server aggregations)
        trackRead(2 + (membersSnap.size || 1) + 4, `leadership_overview/${monthKey}`);

        const doneAt = Date.now();
        sessionCache = {
          monthKey,
          rollup: nextRollup,
          prevRollup: nextPrevRollup,
          fallback: nextFallback,
          members: nextMembers,
          loadedAtMs: doneAt,
        };

        setRollup(nextRollup);
        setPrevRollup(nextPrevRollup);
        setFallback(nextFallback);
        setMembersSnapshot(nextMembers);
        setLastLoadedAtMs(doneAt);
        setCooldownLeftSec(Math.ceil(ANALYTICS_REFRESH_COOLDOWN_MS / 1000));

        if (isManual) {
          showToast(
            pickText(lang, 'تم تحديث مؤشرات الأداء بنجاح.', 'Performance analytics refreshed.'),
            'success'
          );
        }
      } catch {
        setError(
          pickText(
            lang,
            'تعذّر قراءة مؤشرات الأداء الكاملة حالياً. تحقّق من صلاحيات الأدمن الرئيسي.',
            'Could not load full performance metrics. Verify primary admin permissions.'
          )
        );
      } finally {
        setLoading(false);
      }
    },
    [lang, lastLoadedAtMs, monthKey, prevMonthKey, sessionMode, showToast]
  );

  // One-time load respecting existing session cache cooldown (ZERO onSnapshot)
  useEffect(() => {
    if (fetchedOnceRef.current) return;
    fetchedOnceRef.current = true;
    const hasFreshCache =
      sessionCache &&
      sessionCache.monthKey === monthKey &&
      Date.now() - sessionCache.loadedAtMs < ANALYTICS_REFRESH_COOLDOWN_MS;
    if (!hasFreshCache) {
      void fetchDashboardMetrics(false);
    }
  }, [fetchDashboardMetrics, monthKey]);

  // 1s cooldown countdown ticker
  useEffect(() => {
    if (cooldownLeftSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownLeftSec(
        getRemainingCooldownSec(lastLoadedAtMs, Date.now(), ANALYTICS_REFRESH_COOLDOWN_MS)
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownLeftSec, lastLoadedAtMs]);

  const teamSummary = useMemo(
    () => computeTeamSummaryStats(membersSnapshot, todayKey),
    [membersSnapshot, todayKey]
  );

  // Combine cached ledger positive sum as secondary backup when server aggregate is unavailable
  const cachedLedgerPositiveSum = useMemo(
    () => pointsLedger.reduce((acc, e) => (e.delta > 0 ? acc + e.delta : acc), 0),
    [pointsLedger]
  );

  const metrics = useMemo(
    () =>
      mergeRollupWithFallbackCounts({
        rollup,
        fallback: {
          ...fallback,
          pointsAwardedTotal: Math.max(fallback.pointsAwardedTotal || 0, cachedLedgerPositiveSum),
        },
        memberVisitDaysSum: teamSummary.totalVisitDays,
        memberPointsSum: teamSummary.totalMemberPoints,
        pendingJoinRequestsCount: pendingRequestsCount,
      }),
    [cachedLedgerPositiveSum, fallback, pendingRequestsCount, rollup, teamSummary]
  );

  const prevTasksDone = prevRollup.tasksByStatus.done;
  const ideasTrend = computeTrendDelta(metrics.ideasTotal, prevRollup.ideasTotal);
  const tasksTrend = computeTrendDelta(metrics.tasksByStatus.done, prevTasksDone);
  const visitsTrend = computeTrendDelta(metrics.activeVisitsTotal, prevRollup.activeVisitsTotal);

  const filteredTableBase = useMemo(
    () => filterMembersByTimeRange(membersSnapshot, timeRange, todayKey),
    [membersSnapshot, timeRange, todayKey]
  );

  const tableRows = useMemo(
    () => searchAndSortMembers(filteredTableBase.rows, searchQuery, sortKey, sortDir),
    [filteredTableBase.rows, searchQuery, sortDir, sortKey]
  );

  const top3Uids = useMemo(() => {
    const ranked = [...membersSnapshot].sort((a, b) => b.points - a.points).slice(0, 3);
    return new Map(ranked.map((m, idx) => [m.uid, idx + 1]));
  }, [membersSnapshot]);

  const handleSort = (nextKey: TeamSortKey) => {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === 'name' ? 'asc' : 'desc');
    }
  };

  const myTier = currentUser ? calculateTier(currentUser.points) : null;
  const vsPrevLabel = pickText(lang, `مقابل ${prevMonthKey}`, `vs ${prevMonthKey}`);

  const maxCategoryVal = Math.max(
    1,
    metrics.ideasByCategory.marketing,
    metrics.ideasByCategory.entertainment,
    metrics.ideasByCategory.advertising,
    metrics.ideasByCategory.educational
  );

  const taskPipelineTotal = Math.max(1, metrics.tasksTotal);
  const taskStatuses = [
    { id: 'todo', label: pickText(lang, 'جديد', 'New'), count: metrics.tasksByStatus.todo },
    { id: 'in_progress', label: pickText(lang, 'قيد التنفيذ', 'In Progress'), count: metrics.tasksByStatus.in_progress },
    { id: 'reviewing', label: pickText(lang, 'قيد المراجعة', 'Review'), count: metrics.tasksByStatus.reviewing },
    { id: 'done', label: pickText(lang, 'مكتمل', 'Completed'), count: metrics.tasksByStatus.done },
  ];

  const kpiCards: Array<{
    key: string;
    label: string;
    value: string | number;
    hint: string;
    icon: React.FC<{ className?: string }>;
    trend?: TrendInfo;
    accent?: boolean;
    onClick?: () => void;
  }> = [
    {
      key: 'members',
      label: pickText(lang, 'الأعضاء النشطون', 'Active Members'),
      value: teamSummary.approvedMembers,
      hint: pickText(
        lang,
        `${teamSummary.activeThisWeek} نشط هذا الأسبوع`,
        `${teamSummary.activeThisWeek} active this week`
      ),
      icon: Users,
      onClick: () => setActiveRoute('admin-roles'),
    },
    {
      key: 'ideas',
      label: pickText(lang, 'الأفكار الإبداعية', 'Ideas Pipeline'),
      value: metrics.ideasTotal,
      hint: pickText(
        lang,
        `${metrics.featuredTotal} أبرز · ${metrics.avgRating > 0 ? `${metrics.avgRating}/10` : '—'}`,
        `${metrics.featuredTotal} featured · ${metrics.avgRating > 0 ? `${metrics.avgRating}/10` : '—'}`
      ),
      icon: Lightbulb,
      trend: ideasTrend,
      onClick: () => setActiveRoute('dept-ideas'),
    },
    {
      key: 'planning',
      label: pickText(lang, 'تنفيذ التخطيط', 'Planning Execution'),
      value: `${metrics.completionRatePct}%`,
      hint: pickText(
        lang,
        `${metrics.tasksByStatus.done}/${metrics.tasksTotal} مهمة · ${metrics.handoffsTotal} دفعة`,
        `${metrics.tasksByStatus.done}/${metrics.tasksTotal} tasks · ${metrics.handoffsTotal} batches`
      ),
      icon: CalendarClock,
      trend: tasksTrend,
      onClick: () => setActiveRoute('dept-planning'),
    },
    {
      key: 'points',
      label: pickText(lang, 'النقاط الممنوحة', 'Points Awarded'),
      value: metrics.pointsAwardedTotal.toLocaleString('en-US'),
      hint: pickText(lang, 'موثّقة في السجل الرسمي', 'Official points ledger'),
      icon: Award,
      accent: true,
      onClick: () => setActiveRoute('admin-points'),
    },
    {
      key: 'visits',
      label: pickText(lang, 'زيارات المنصة', 'Platform Visits'),
      value: metrics.activeVisitsTotal,
      hint: pickText(lang, 'أيام النشاط الفريدة المسجلة', 'Unique active member days'),
      icon: Activity,
      trend: visitsTrend,
    },
    {
      key: 'pending',
      label: pickText(lang, 'طلبات وإجراءات معلقة', 'Pending Actions'),
      value: metrics.pendingActionsTotal,
      hint: pickText(
        lang,
        `${metrics.pendingLeaves} إجازة · ${metrics.openIncidents + metrics.openMemberReports} بلاغ/تنبيه`,
        `${metrics.pendingLeaves} leaves · ${metrics.openIncidents + metrics.openMemberReports} open items`
      ),
      icon: AlertTriangle,
      accent: metrics.pendingActionsTotal > 0,
      onClick: () =>
        setActiveRoute(
          (pendingRequestsCount > 0
            ? 'admin-requests'
            : metrics.pendingLeaves > 0
            ? 'admin-leaves'
            : 'admin-incidents') as AppRoute
        ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Compact Toolbar: Time-Range Filter + Personal Tier Strip + Zero-Waste Refresh */}
      <div className="sagb-panel rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'week', ar: 'هذا الأسبوع', en: 'This Week' },
              { id: 'month', ar: 'هذا الشهر', en: 'This Month' },
              { id: 'season', ar: 'الموسم الحالي', en: 'Current Season' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTimeRange(tab.id)}
              className={`h-8 px-3.5 rounded-lg text-xs font-extrabold border transition-colors cursor-pointer whitespace-nowrap ${
                timeRange === tab.id
                  ? 'bg-[#5A0A0E] border-[#6E0C12] text-white'
                  : 'bg-[var(--surface)] border-[var(--border-subtle)] text-[var(--text)] opacity-75 hover:opacity-100 hover:bg-[var(--hover-bg)]'
              }`}
            >
              {isEn ? tab.en : tab.ar}
            </button>
          ))}
          <span className="text-[11px] font-mono text-[var(--text)] opacity-55 px-1.5">
            {monthKey}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {currentUser && myTier && (
            <button
              type="button"
              onClick={() => setActiveRoute('profile')}
              className="h-8 px-3 rounded-lg bg-[var(--hover-bg)] border border-[var(--border-subtle)] inline-flex items-center gap-2 text-xs font-bold text-[var(--text)] cursor-pointer whitespace-nowrap"
            >
              <Trophy className="w-3.5 h-3.5 text-[#630404] shrink-0" />
              <span className="opacity-70">{pickText(lang, 'نقاطي:', 'My Points:')}</span>
              <span className="font-mono font-extrabold text-[#630404] tabular-nums">
                {currentUser.points}
              </span>
              <span className="opacity-55 hidden sm:inline">
                · {tierLabel(myTier.id, lang, myTier.label)}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={loading || cooldownLeftSec > 0}
            onClick={() => void fetchDashboardMetrics(true)}
            className="h-8 px-3.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:border-[#6E0C12] text-xs font-extrabold text-[var(--text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>
              {cooldownLeftSec > 0
                ? pickText(lang, `تحديث الإحصائيات (${cooldownLeftSec}ث)`, `Refresh (${cooldownLeftSec}s)`)
                : pickText(lang, 'تحديث الإحصائيات', 'Refresh Analytics')}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/35 text-xs font-bold text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* 6-Card Agency-Wide Executive KPI Row */}
      <section
        aria-label={pickText(lang, 'مؤشرات الأداء التنفيذية', 'Executive Performance KPIs')}
        className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5"
      >
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.key}
              type="button"
              onClick={card.onClick}
              disabled={!card.onClick}
              className={`sagb-panel sagb-panel-hover rounded-xl p-4 flex flex-col justify-between gap-2.5 ${
                isEn ? 'text-left' : 'text-right'
              } ${card.onClick ? 'cursor-pointer' : 'cursor-default'} ${
                card.accent ? 'border-[#6E0C12]/45' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-[11px] font-bold text-[var(--text)] opacity-70 truncate">
                  {card.label}
                </span>
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    card.accent
                      ? 'bg-[#5A0A0E] text-white'
                      : 'bg-[var(--hover-bg)] text-[#630404]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 w-full">
                <span
                  dir="ltr"
                  className={`font-mono text-2xl font-extrabold tabular-nums ${
                    card.accent ? 'text-[#5A0A0E] dark:text-white' : 'text-[var(--text)]'
                  }`}
                >
                  {loading && lastLoadedAtMs === 0 ? '…' : card.value}
                </span>
                {card.trend && <TrendBadge trend={card.trend} vsLabel={vsPrevLabel} />}
              </div>

              <span className="text-[11px] font-semibold text-[var(--text)] opacity-60 leading-snug">
                {card.hint}
              </span>
            </button>
          );
        })}
      </section>

      {/* Department Performance Breakdown */}
      <section aria-label={pickText(lang, 'أداء الأقسام', 'Department Performance Breakdown')} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-extrabold text-[var(--text)] flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#630404]" />
            <span>{pickText(lang, 'مقارنة أداء الأقسام', 'Department Performance Breakdown')}</span>
          </h3>
          <span className="text-xs text-[var(--text)] opacity-60">
            {pickText(
              lang,
              'إحصائيات مجمّعة للأقسام الثلاثة دون تحميل السجلات الخام',
              'Aggregated scorecard across all 3 departments without raw scans'
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Ideas Department Card */}
          <div className="sagb-panel rounded-xl p-5 space-y-4 flex flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#5A0A0E] text-white flex items-center justify-center shrink-0">
                  <Lightbulb className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-sm font-extrabold text-[var(--text)]">
                    {pickText(lang, 'قسم الأفكار', 'Ideas Department')}
                  </h4>
                  <p className="text-[11px] text-[var(--text)] opacity-60">
                    {pickText(
                      lang,
                      `${metrics.avgRating > 0 ? `متوسط ${metrics.avgRating}/10` : 'بانتظار التقييمات'} · ${metrics.commentsTotal} تعليق`,
                      `${metrics.avgRating > 0 ? `Avg ${metrics.avgRating}/10` : 'Awaiting ratings'} · ${metrics.commentsTotal} comments`
                    )}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xl font-extrabold text-[var(--text)] tabular-nums">
                {metrics.ideasTotal}
              </span>
            </div>

            {metrics.ideasTotal === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-6 text-center text-xs text-[var(--text)] opacity-60">
                <Lightbulb className="w-5 h-5 mb-1.5 opacity-40" />
                <span>{pickText(lang, 'لا توجد أفكار مسجلة بعد.', 'No ideas submitted yet.')}</span>
              </div>
            ) : (
              <div className="space-y-2.5 flex-1">
                {IDEA_CATEGORIES.map((cat) => {
                  const val = metrics.ideasByCategory[cat.id] || 0;
                  const pct = Math.round((val / maxCategoryVal) * 100);
                  const catLabel = isEn
                    ? cat.id.charAt(0).toUpperCase() + cat.id.slice(1)
                    : cat.label;
                  return (
                    <div key={cat.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[var(--text)] opacity-85">{catLabel}</span>
                        <span className="font-mono font-bold text-[var(--text)] tabular-nums">
                          {val}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[var(--hover-bg)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            CATEGORY_BAR_CLASSES[cat.id] || 'bg-[#5A0A0E]'
                          }`}
                          style={{ width: `${val > 0 ? Math.max(6, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
              <span className="text-[var(--text)] opacity-70">
                {pickText(lang, 'دفعات محوّلة للتخطيط:', 'Handoffs sent:')}{' '}
                <strong className="font-mono text-[var(--text)]">{metrics.handoffsTotal}</strong>
              </span>
              <span className="inline-flex items-center gap-1 font-bold text-[#630404]">
                <Sparkles className="w-3.5 h-3.5" />
                {pickText(lang, `${metrics.featuredTotal} أبرز`, `${metrics.featuredTotal} featured`)}
              </span>
            </div>
          </div>

          {/* Planning Department Card */}
          <div className="sagb-panel rounded-xl p-5 space-y-4 flex flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#5A0A0E] text-white flex items-center justify-center shrink-0">
                  <CalendarClock className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-sm font-extrabold text-[var(--text)]">
                    {pickText(lang, 'قسم التخطيط', 'Planning Department')}
                  </h4>
                  <p className="text-[11px] text-[var(--text)] opacity-60">
                    {pickText(
                      lang,
                      `${metrics.handoffsTotal} دفعة مستلمة · إنجاز ${metrics.completionRatePct}%`,
                      `${metrics.handoffsTotal} batches · ${metrics.completionRatePct}% completed`
                    )}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xl font-extrabold text-[var(--text)] tabular-nums">
                {metrics.tasksTotal}
              </span>
            </div>

            {metrics.tasksTotal === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-6 text-center text-xs text-[var(--text)] opacity-60">
                <CalendarClock className="w-5 h-5 mb-1.5 opacity-40" />
                <span>{pickText(lang, 'لا توجد مهام تخطيط بعد.', 'No planning tasks yet.')}</span>
              </div>
            ) : (
              <div className="space-y-4 flex-1">
                {/* Stacked Execution Bar */}
                <div className="w-full h-3 rounded-full bg-[var(--hover-bg)] overflow-hidden flex">
                  {taskStatuses.map((s) =>
                    s.count > 0 ? (
                      <div
                        key={s.id}
                        title={`${s.label}: ${s.count}`}
                        className={`h-full ${TASK_BAR_CLASSES[s.id]}`}
                        style={{ width: `${(s.count / taskPipelineTotal) * 100}%` }}
                      />
                    ) : null
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {taskStatuses.map((s) => (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-lg bg-[var(--hover-bg)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--text)] opacity-85 truncate">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${TASK_BAR_CLASSES[s.id]}`} />
                        {s.label}
                      </span>
                      <span className="font-mono text-xs font-extrabold text-[var(--text)] tabular-nums">
                        {s.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
              <span className="text-[var(--text)] opacity-70">
                {pickText(lang, 'نسبة الإنجاز:', 'Completion rate:')}
              </span>
              <span className="inline-flex items-center gap-1 font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {metrics.completionRatePct}%
              </span>
            </div>
          </div>

          {/* Management Department Card */}
          <div className="sagb-panel rounded-xl p-5 space-y-4 flex flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#5A0A0E] text-white flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-sm font-extrabold text-[var(--text)]">
                    {pickText(lang, 'قسم الإدارة', 'Management Department')}
                  </h4>
                  <p className="text-[11px] text-[var(--text)] opacity-60">
                    {pickText(
                      lang,
                      'الإجازات، التقارير، الاجتماعات والتنبيهات',
                      'Leaves, reports, meetings & incidents'
                    )}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xl font-extrabold text-[var(--text)] tabular-nums">
                {metrics.approvedLeaves + metrics.publishedReports + metrics.meetingsScheduled + metrics.resolvedIncidents}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 flex-1">
              {[
                {
                  label: pickText(lang, 'إجازات معتمدة', 'Approved Leaves'),
                  value: metrics.approvedLeaves,
                  sub: pickText(lang, `${metrics.pendingLeaves} معلقة`, `${metrics.pendingLeaves} pending`),
                },
                {
                  label: pickText(lang, 'تقارير منشورة', 'Published Reports'),
                  value: metrics.publishedReports,
                  sub: pickText(lang, 'موثقة رسمياً', 'Official log'),
                },
                {
                  label: pickText(lang, 'اجتماعات مجدولة', 'Meetings'),
                  value: metrics.meetingsScheduled,
                  sub: pickText(lang, 'ديسكورد / فعاليات', 'Discord & events'),
                },
                {
                  label: pickText(lang, 'تنبيهات محلولة', 'Resolved Incidents'),
                  value: metrics.resolvedIncidents,
                  sub: pickText(lang, `${metrics.openIncidents} مفتوحة`, `${metrics.openIncidents} open`),
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-3 rounded-lg bg-[var(--hover-bg)] border border-[var(--border-subtle)] space-y-1"
                >
                  <div className="text-[11px] font-bold text-[var(--text)] opacity-70 truncate">
                    {stat.label}
                  </div>
                  <div className="font-mono text-lg font-extrabold text-[var(--text)] tabular-nums">
                    {stat.value}
                  </div>
                  <div className="text-[10px] text-[var(--text)] opacity-55">{stat.sub}</div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
              <span className="text-[var(--text)] opacity-70">
                {pickText(lang, 'بلاغات أعضاء مفتوحة:', 'Open member reports:')}
              </span>
              <span className="font-mono font-extrabold text-[var(--text)] tabular-nums">
                {metrics.openMemberReports}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Team Engagement & Attendance Table */}
      <section aria-label={pickText(lang, 'أداء ومشاركات الفريق', 'Team Engagement Table')} className="sagb-panel rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-[var(--text)] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#630404]" />
              <span>{pickText(lang, 'أداء ومشاركات الفريق', 'Team Engagement & Attendance')}</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#5A0A0E] text-white tabular-nums">
                {tableRows.length}
              </span>
            </h3>
            {!filteredTableBase.matchedWindow && (
              <p className="text-[11px] text-[var(--text)] opacity-60 mt-0.5">
                {pickText(
                  lang,
                  'لا يوجد أعضاء نشطون في هذه الفترة؛ يتم عرض جميع الأعضاء كمرجع.',
                  'No active members in this exact window; showing all members for reference.'
                )}
              </p>
            )}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className={`w-3.5 h-3.5 text-[var(--text)] opacity-50 absolute top-1/2 -translate-y-1/2 ${isEn ? 'left-3' : 'right-3'}`} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={pickText(lang, 'بحث بالاسم أو الدور...', 'Search member or role...')}
              className={`w-full h-9 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text)] focus:border-[#6E0C12] focus:outline-none ${
                isEn ? 'pl-9 pr-3 text-left' : 'pr-9 pl-3 text-right'
              }`}
            />
          </div>
        </div>

        {loading && membersSnapshot.length === 0 ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs font-bold text-[var(--text)] opacity-70">
            <Loader2 className="w-4 h-4 animate-spin text-[#630404]" />
            <span>{pickText(lang, 'جارٍ تحميل بيانات الفريق...', 'Loading team metrics...')}</span>
          </div>
        ) : tableRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-[var(--text)] opacity-65">
            {pickText(lang, 'لا يوجد أعضاء مطابقون لبحثك.', 'No members match your search.')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text)] opacity-70 bg-[var(--hover-bg)]">
                  {(
                    [
                      { key: 'name', label: pickText(lang, 'العضو والمنصب', 'Member & Role'), align: isEn ? 'text-left' : 'text-right' },
                      { key: 'ideas', label: pickText(lang, 'الأفكار', 'Ideas'), align: 'text-center' },
                      { key: 'comments', label: pickText(lang, 'التعليقات', 'Comments'), align: 'text-center' },
                      { key: 'ratings', label: pickText(lang, 'التقييمات', 'Ratings'), align: 'text-center' },
                      { key: 'tasks', label: pickText(lang, 'المهام', 'Tasks'), align: 'text-center' },
                      { key: 'visits', label: pickText(lang, 'أيام النشاط', 'Active Days'), align: 'text-center' },
                      { key: 'streak', label: pickText(lang, 'السلسلة', 'Streak'), align: 'text-center' },
                      { key: 'lastActive', label: pickText(lang, 'آخر نشاط', 'Last Active'), align: 'text-center' },
                      { key: 'points', label: pickText(lang, 'النقاط واللهب', 'Points & Flame'), align: isEn ? 'text-right' : 'text-left' },
                    ] as Array<{ key: TeamSortKey; label: string; align: string }>
                  ).map((col) => {
                    const active = sortKey === col.key;
                    return (
                      <th key={col.key} className={`py-3 px-3 font-extrabold whitespace-nowrap ${col.align}`}>
                        <button
                          type="button"
                          onClick={() => handleSort(col.key)}
                          className={`inline-flex items-center gap-1 cursor-pointer hover:opacity-100 ${
                            active ? 'text-[#630404] dark:text-white opacity-100' : ''
                          }`}
                        >
                          <span>{col.label}</span>
                          {active &&
                            (sortDir === 'desc' ? (
                              <ArrowDown className="w-3 h-3" />
                            ) : (
                              <ArrowUp className="w-3 h-3" />
                            ))}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {tableRows.map((m) => {
                  const s = m.stats || createEmptyMemberStats();
                  const flame = computeFlameTier(m);
                  const topRank = top3Uids.get(m.uid);
                  return (
                    <tr
                      key={m.uid}
                      className={`hover:bg-[var(--hover-bg)] transition-colors ${
                        topRank
                          ? isEn
                            ? 'border-l-2 border-l-[#5A0A0E]'
                            : 'border-r-2 border-r-[#5A0A0E]'
                          : ''
                      }`}
                    >
                      <td className="py-3 px-3.5">
                        <div className="flex items-start gap-2.5 min-w-[210px]">
                          <AvatarWithFlame
                            member={m}
                            name={m.displayName}
                            src={m.photoURL}
                            uid={m.uid}
                            size="sm"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {topRank && (
                                <span className="w-4 h-4 rounded-full bg-[#5A0A0E] text-white text-[10px] font-mono font-extrabold inline-flex items-center justify-center shrink-0">
                                  {topRank}
                                </span>
                              )}
                              <span className="font-bold text-[var(--text)] truncate">
                                {m.displayName}
                              </span>
                            </div>
                            <MaroonBadgeStrip member={m} maxBadges={2} compact />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono font-bold text-[var(--text)] tabular-nums">
                        {s.ideasCount}
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono text-[var(--text)] opacity-85 tabular-nums">
                        {s.commentsCount}
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono text-[var(--text)] opacity-85 tabular-nums">
                        {s.ratingsCount}
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {s.tasksCompleted}
                      </td>
                      <td className="py-3 px-2.5 text-center font-mono font-bold text-[var(--text)] tabular-nums">
                        {s.visitDaysCount}
                      </td>
                      <td className="py-3 px-2.5 text-center">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--hover-bg)] border border-[var(--border-subtle)] text-[11px] font-mono font-extrabold text-[var(--text)] tabular-nums">
                          <Flame className="w-3 h-3 text-[#630404]" />
                          {s.streakDays}
                        </span>
                      </td>
                      <td className="py-3 px-2.5 text-center text-[11px] text-[var(--text)] opacity-65 whitespace-nowrap">
                        {m.lastActiveAt
                          ? formatMuscatDateTime(m.lastActiveAt, lang)
                          : m.lastActiveDay || pickText(lang, 'غير مسجّل', '—')}
                      </td>
                      <td className={`py-3 px-3.5 whitespace-nowrap ${isEn ? 'text-right' : 'text-left'}`}>
                        <div className="font-mono text-sm font-extrabold text-[#5A0A0E] dark:text-white tabular-nums">
                          {m.points}
                        </div>
                        <div className="text-[10px] font-bold text-[var(--text)] opacity-60">
                          {isEn ? flame.labelEn : flame.labelAr}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
