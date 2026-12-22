import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Flame,
  Lightbulb,
  Loader2,
  RefreshCw,
  Send,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import { IDEA_CATEGORIES } from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import {
  ANALYTICS_REFRESH_COOLDOWN_MS,
  createEmptyMemberStats,
  createEmptyRollup,
  getBadgeColorClass,
  getEngagementScore,
  getMemberBadges,
  getMuscatDateKey,
  getMuscatMonthKey,
  getRemainingCooldownSec,
  normalizeMemberStats,
  normalizeRollup,
} from '../lib/gamification';
import { formatMuscatDateTime } from '../lib/governance';
import { pickText, useLang } from '../lib/i18n';
import { trackRead } from '../lib/quotaTelemetry';
import type { AnalyticsRollup, MemberProfile } from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { renderBadgeIcon } from './ExecutiveGamificationTab';

type TimeFilter = 'week' | 'month' | 'season';

const CATEGORY_BAR_STYLES: Record<string, string> = {
  marketing: 'bg-[#5A0A0E]',
  entertainment: 'bg-amber-500/80',
  advertising: 'bg-sky-500/80',
  educational: 'bg-emerald-500/80',
};

export const ExecutiveAnalyticsTab: React.FC = () => {
  const { engagementConfig, sessionMode, showToast, members: contextMembers } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const [timeFilter, setTimeFilter] = useState<TimeFilter>('month');
  const [rollup, setRollup] = useState<AnalyticsRollup>(() =>
    createEmptyRollup(getMuscatMonthKey())
  );
  const [membersSnapshot, setMembersSnapshot] = useState<MemberProfile[]>(contextMembers);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastReadsCount, setLastReadsCount] = useState<number>(0);
  const [lastLoadedAtMs, setLastLoadedAtMs] = useState<number>(0);
  const [cooldownLeftSec, setCooldownLeftSec] = useState<number>(0);
  const fetchedOnceRef = useRef(false);

  const monthKey = getMuscatMonthKey();

  const fetchAnalytics = useCallback(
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
        // Strictly ZERO-WASTE: 1 rollup doc + 1 bounded members query (limit 50) + 1 config doc already cached in context!
        const [rollupSnap, membersSnap] = await Promise.all([
          getDoc(doc(db, 'analytics_rollups', monthKey)),
          getDocs(query(collection(db, 'members'), limit(50))),
        ]);

        const opsCount = 1 + (membersSnap.size || 1);
        trackRead(opsCount, `executive_analytics/${monthKey}`);
        setLastReadsCount(opsCount);

        if (rollupSnap.exists()) {
          setRollup(normalizeRollup(monthKey, rollupSnap.data()));
        } else {
          setRollup(createEmptyRollup(monthKey));
        }

        const mappedMembers: MemberProfile[] = membersSnap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            uid: String(data.uid || d.id),
            displayName: String(data.displayName || 'عضو ساجب'),
            title: String(data.title || 'عضو الفريق'),
            photoURL: typeof data.photoURL === 'string' && data.photoURL ? data.photoURL : undefined,
            role: (data.role as MemberProfile['role']) || 'member',
            approvalStatus: (data.approvalStatus as MemberProfile['approvalStatus']) || 'pending',
            onboardingCompleted: Boolean(data.onboardingCompleted),
            onboardingStatus: (data.onboardingStatus as MemberProfile['onboardingStatus']) || 'approved',
            points: typeof data.points === 'number' ? data.points : 0,
            departmentIds: Array.isArray(data.departmentIds) ? (data.departmentIds as MemberProfile['departmentIds']) : [],
            headDepartmentIds: Array.isArray(data.headDepartmentIds) ? (data.headDepartmentIds as MemberProfile['headDepartmentIds']) : [],
            writeDepartmentIds: Array.isArray(data.writeDepartmentIds) ? (data.writeDepartmentIds as MemberProfile['writeDepartmentIds']) : [],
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
        });
        setMembersSnapshot(mappedMembers);

        const doneAt = Date.now();
        setLastLoadedAtMs(doneAt);
        setCooldownLeftSec(Math.ceil(ANALYTICS_REFRESH_COOLDOWN_MS / 1000));
        if (isManual) {
          showToast(
            pickText(lang, 'تم تحديث التحليلات بنجاح.', 'Analytics refreshed.'),
            'success'
          );
        }
      } catch {
        setError(
          pickText(
            lang,
            'تعذّر تحميل بيانات التحليلات حالياً. تأكد من صلاحية الإدارة العليا.',
            'Could not load analytics data. Verify primary admin permissions.'
          )
        );
      } finally {
        setLoading(false);
      }
    },
    [lang, lastLoadedAtMs, monthKey, sessionMode, showToast]
  );

  // Lazy load ONLY when this tab mounts (never on portal load or other tabs; ZERO onSnapshot)
  useEffect(() => {
    if (fetchedOnceRef.current) return;
    fetchedOnceRef.current = true;
    void fetchAnalytics(false);
  }, [fetchAnalytics]);

  // Cooldown countdown ticker
  useEffect(() => {
    if (cooldownLeftSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownLeftSec(getRemainingCooldownSec(lastLoadedAtMs, Date.now(), ANALYTICS_REFRESH_COOLDOWN_MS));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownLeftSec, lastLoadedAtMs]);

  const avgRatingOverall = useMemo(() => {
    if (rollup.ratingsTotal <= 0) return 0;
    return Math.round((rollup.ratingsSum / rollup.ratingsTotal) * 10) / 10;
  }, [rollup.ratingsSum, rollup.ratingsTotal]);

  const filteredMembers = useMemo(() => {
    const todayKey = getMuscatDateKey();
    const todayMs = Date.parse(`${todayKey}T23:59:59+04:00`);
    const daysWindow = timeFilter === 'week' ? 7 : timeFilter === 'month' ? 30 : 120;
    const cutoffMs = todayMs - daysWindow * 86_400_000;

    return membersSnapshot.filter((m) => {
      if (timeFilter === 'season') return true;
      if (!m.lastActiveDay) return false;
      const ms = Date.parse(`${m.lastActiveDay}T12:00:00+04:00`);
      return Number.isFinite(ms) && ms >= cutoffMs;
    });
  }, [membersSnapshot, timeFilter]);

  const participationRows = useMemo(() => {
    return [...(filteredMembers.length > 0 ? filteredMembers : membersSnapshot)]
      .sort((a, b) => getEngagementScore(b) - getEngagementScore(a) || b.points - a.points)
      .slice(0, 20);
  }, [filteredMembers, membersSnapshot]);

  const topActiveVisitors = useMemo(() => {
    return [...(filteredMembers.length > 0 ? filteredMembers : membersSnapshot)]
      .sort((a, b) => {
        const va = a.stats?.visitDaysCount || 0;
        const vb = b.stats?.visitDaysCount || 0;
        return vb - va || (b.stats?.streakDays || 0) - (a.stats?.streakDays || 0);
      })
      .slice(0, 8);
  }, [filteredMembers, membersSnapshot]);

  const maxCategoryCount = Math.max(
    1,
    rollup.ideasByCategory.marketing,
    rollup.ideasByCategory.entertainment,
    rollup.ideasByCategory.advertising,
    rollup.ideasByCategory.educational
  );

  const taskPipelineTotal = Math.max(
    1,
    rollup.tasksByStatus.todo +
      rollup.tasksByStatus.reviewing +
      rollup.tasksByStatus.in_progress +
      rollup.tasksByStatus.done
  );

  const taskStatuses = [
    {
      id: 'todo',
      labelAr: 'جديد',
      labelEn: 'New',
      count: rollup.tasksByStatus.todo,
      barClass: 'bg-zinc-500',
    },
    {
      id: 'reviewing',
      labelAr: 'قيد المراجعة',
      labelEn: 'Reviewing',
      count: rollup.tasksByStatus.reviewing,
      barClass: 'bg-amber-500/80',
    },
    {
      id: 'in_progress',
      labelAr: 'قيد التنفيذ',
      labelEn: 'In Progress',
      count: rollup.tasksByStatus.in_progress,
      barClass: 'bg-sky-500/80',
    },
    {
      id: 'done',
      labelAr: 'مكتمل',
      labelEn: 'Completed',
      count: rollup.tasksByStatus.done,
      barClass: 'bg-emerald-500/80',
    },
  ] as const;

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="space-y-6">
      {/* Top Toolbar: Time Filters + Refresh with 60s Cooldown */}
      <div className="p-4 rounded-2xl bg-[#111115] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'week', ar: 'هذا الأسبوع', en: 'This Week' },
              { id: 'month', ar: 'هذا الشهر', en: 'This Month' },
              { id: 'season', ar: 'الموسم الحالي', en: 'Current Season' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTimeFilter(f.id)}
              className={`h-8 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                timeFilter === f.id
                  ? 'bg-[#5A0A0E] border-[#6E0C12] text-white'
                  : 'bg-[#0A0A0D] border-white/[0.08] text-zinc-400 hover:text-white'
              }`}
            >
              {isEn ? f.en : f.ar}
            </button>
          ))}
          <span className="text-[11px] font-mono text-zinc-500 px-2">
            {monthKey}
            {lastReadsCount > 0
              ? ` · ${pickText(lang, 'مجمع شهري خفيف', 'Pre-aggregated rollup')}`
              : ''}
          </span>
        </div>

        <button
          type="button"
          disabled={loading || cooldownLeftSec > 0}
          onClick={() => void fetchAnalytics(true)}
          className="h-9 px-3.5 rounded-xl bg-[#0A0A0D] border border-white/[0.12] hover:border-[#6E0C12]/60 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-55 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>
            {cooldownLeftSec > 0
              ? pickText(lang, `تحديث الإحصائيات (${cooldownLeftSec}ث)`, `Refresh (${cooldownLeftSec}s)`)
              : pickText(lang, 'تحديث الإحصائيات', 'Refresh Analytics')}
          </span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/12 border border-red-500/35 text-xs font-bold text-red-200">
          {error}
        </div>
      )}

      {loading && lastLoadedAtMs === 0 ? (
        <div className="p-12 rounded-2xl bg-[#111115] border border-white/[0.08] flex items-center justify-center gap-2 text-zinc-400 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-[#8A0B0B]" />
          {pickText(lang, 'جارٍ قراءة التقرير الشهري المجمع...', 'Loading monthly rollup...')}
        </div>
      ) : (
        <>
          {/* 4-Column Crisp KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: pickText(lang, 'إجمالي الأفكار', 'Total Ideas'),
                value: rollup.ideasTotal,
                hint: pickText(
                  lang,
                  `${rollup.featuredTotal} ضمن أبرز الأفكار`,
                  `${rollup.featuredTotal} featured`
                ),
                icon: Lightbulb,
              },
              {
                label: pickText(lang, 'متوسط التقييم العام', 'Overall Avg Rating'),
                value: avgRatingOverall > 0 ? `${avgRatingOverall} / 10` : '—',
                hint: pickText(
                  lang,
                  `${rollup.ratingsTotal} تقييم مسجّل`,
                  `${rollup.ratingsTotal} ratings logged`
                ),
                icon: Star,
              },
              {
                label: pickText(lang, 'دفعات التحويل للتخطيط', 'Planning Handoffs'),
                value: rollup.handoffsTotal,
                hint: pickText(
                  lang,
                  `${rollup.tasksByStatus.done} مهمة مكتملة`,
                  `${rollup.tasksByStatus.done} tasks done`
                ),
                icon: Send,
              },
              {
                label: pickText(lang, 'إجمالي الزيارات النشطة', 'Active Visits'),
                value: rollup.activeVisitsTotal,
                hint: pickText(
                  lang,
                  `${membersSnapshot.length} عضو في الدليل`,
                  `${membersSnapshot.length} members tracked`
                ),
                icon: Activity,
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={kpi.label}
                  className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-400">{kpi.label}</span>
                    <Icon className="w-4 h-4 text-[#8A0B0B] shrink-0" />
                  </div>
                  <div className="font-mono text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                    {kpi.value}
                  </div>
                  <div className="text-[11px] font-semibold text-zinc-500">{kpi.hint}</div>
                </div>
              );
            })}
          </div>

          {/* 2-Column Charts: Ideas Funnel + Planning Pipeline */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Ideas Breakdown */}
            <section className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#8A0B0B]" />
                  <span>{pickText(lang, 'تقدم الأفكار حسب التصنيف', 'Ideas Funnel by Category')}</span>
                </h3>
                <span className="text-[11px] font-bold text-amber-300">
                  {pickText(
                    lang,
                    `صالة الشرف: ≥ ${engagementConfig.hallOfFame.minRating}/10`,
                    `Hall of Fame: ≥ ${engagementConfig.hallOfFame.minRating}/10`
                  )}
                </span>
              </div>

              <div className="space-y-3.5">
                {IDEA_CATEGORIES.map((cat) => {
                  const count = rollup.ideasByCategory[cat.id] || 0;
                  const pct = Math.round((count / maxCategoryCount) * 100);
                  return (
                    <div key={cat.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-zinc-200">{cat.label}</span>
                        <span className="font-mono font-bold text-white tabular-nums">{count}</span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-[#0A0A0D] border border-white/[0.06] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            CATEGORY_BAR_STYLES[cat.id] || 'bg-[#5A0A0E]'
                          }`}
                          style={{ width: `${count > 0 ? Math.max(6, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                <span>
                  {pickText(lang, 'أبرز الأفكار (PDF):', 'Featured Ideas (PDF):')}{' '}
                  <strong className="font-mono text-white">{rollup.featuredTotal}</strong>
                </span>
                <span>
                  {pickText(lang, 'التعليقات المسجلة:', 'Comments logged:')}{' '}
                  <strong className="font-mono text-white">{rollup.commentsTotal}</strong>
                </span>
              </div>
            </section>

            {/* Planning Pipeline */}
            <section className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-300" />
                  <span>{pickText(lang, 'تقدم خط التخطيط والمهام', 'Planning Pipeline Status')}</span>
                </h3>
                <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                  {pickText(
                    lang,
                    `${rollup.handoffsTotal} دفعة مستلمة`,
                    `${rollup.handoffsTotal} handoffs`
                  )}
                </span>
              </div>

              {/* Stacked Progress Strip */}
              <div className="w-full h-3.5 rounded-full bg-[#0A0A0D] border border-white/[0.08] overflow-hidden flex">
                {taskStatuses.map((s) =>
                  s.count > 0 ? (
                    <div
                      key={s.id}
                      title={`${isEn ? s.labelEn : s.labelAr}: ${s.count}`}
                      className={`h-full ${s.barClass}`}
                      style={{ width: `${(s.count / taskPipelineTotal) * 100}%` }}
                    />
                  ) : null
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                {taskStatuses.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-[#0A0A0D] border border-white/[0.06] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${s.barClass}`} />
                      <span className="text-xs font-bold text-zinc-300 truncate">
                        {isEn ? s.labelEn : s.labelAr}
                      </span>
                    </div>
                    <span className="font-mono text-sm font-extrabold text-white tabular-nums">
                      {s.count}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* 2-Column Lower Grid: Participation Breakdown Table + Active Visitors */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Participation Table */}
            <section className="xl:col-span-8 rounded-2xl bg-[#111115] border border-white/[0.08] overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#8A0B0B]" />
                  <span>{pickText(lang, 'أكثر الأعضاء مشاركة', 'Top Participating Members')}</span>
                </h3>
                <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                  {participationRows.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-zinc-400">
                      <th className={`py-3 px-4 font-bold ${isEn ? 'text-left' : 'text-right'}`}>
                        {pickText(lang, 'العضو والأوسمة', 'Member & Badges')}
                      </th>
                      <th className="py-3 px-2.5 font-bold text-center">
                        {pickText(lang, 'الأفكار', 'Ideas')}
                      </th>
                      <th className="py-3 px-2.5 font-bold text-center">
                        {pickText(lang, 'التقييمات', 'Ratings')}
                      </th>
                      <th className="py-3 px-2.5 font-bold text-center">
                        {pickText(lang, 'التعليقات', 'Comments')}
                      </th>
                      <th className="py-3 px-2.5 font-bold text-center">
                        {pickText(lang, 'مهام منجزة', 'Tasks')}
                      </th>
                      <th className={`py-3 px-4 font-bold ${isEn ? 'text-right' : 'text-left'}`}>
                        {pickText(lang, 'النقاط', 'Points')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {participationRows.map((m) => {
                      const s = m.stats || createEmptyMemberStats();
                      const badges = getMemberBadges(m, engagementConfig.badges);
                      return (
                        <tr key={m.uid} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-start gap-2.5 min-w-[200px]">
                              <AvatarWithFlame member={m} name={m.displayName} src={m.photoURL} size="sm" />
                              <div className="min-w-0 space-y-1">
                                <div className="font-bold text-white truncate">{m.displayName}</div>
                                <MaroonBadgeStrip member={m} maxBadges={2} compact />
                                {badges.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {badges.slice(0, 2).map((b) => (
                                      <span
                                        key={b.id}
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold ${getBadgeColorClass(b.color)}`}
                                      >
                                        {renderBadgeIcon(b.icon, 'w-2.5 h-2.5')}
                                        <span>{b.label}</span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-2.5 text-center font-mono text-zinc-200 tabular-nums">
                            {s.ideasCount}
                          </td>
                          <td className="py-3 px-2.5 text-center font-mono text-zinc-200 tabular-nums">
                            {s.ratingsCount}
                          </td>
                          <td className="py-3 px-2.5 text-center font-mono text-zinc-400 tabular-nums">
                            {s.commentsCount}
                          </td>
                          <td className="py-3 px-2.5 text-center font-mono text-emerald-300 tabular-nums">
                            {s.tasksCompleted}
                          </td>
                          <td className={`py-3 px-4 font-mono font-extrabold text-white tabular-nums ${isEn ? 'text-right' : 'text-left'}`}>
                            {m.points}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Active Visits & Streaks */}
            <section className="xl:col-span-4 rounded-2xl bg-[#111115] border border-white/[0.08] overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-300" />
                <h3 className="text-sm font-extrabold text-white">
                  {pickText(lang, 'معدل الدخول وأيام النشاط', 'Visits & Active Streaks')}
                </h3>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {topActiveVisitors.map((m) => {
                  const s = m.stats || createEmptyMemberStats();
                  return (
                    <div key={m.uid} className="px-4 py-3 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarWithFlame member={m} name={m.displayName} src={m.photoURL} size="sm" />
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-bold text-white truncate">{m.displayName}</div>
                          <MaroonBadgeStrip member={m} maxBadges={1} compact />
                          <div className="text-[10px] text-zinc-500 truncate">
                            {m.lastActiveAt
                              ? formatMuscatDateTime(m.lastActiveAt, lang)
                              : m.lastActiveDay || pickText(lang, 'لم يُسجّل دخول بعد', 'No visit logged')}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-extrabold font-mono tabular-nums">
                          <Flame className="w-3 h-3" />
                          {s.streakDays}
                        </span>
                        <span className="text-xs font-mono font-bold text-white tabular-nums">
                          {s.visitDaysCount}d
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
