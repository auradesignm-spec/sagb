import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarDays,
  Check,
  CheckCircle2,
  Gift,
  Minus,
  Plus,
  Search,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { POINTS_CATEGORIES } from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import {
  computeSeasonLeaderboard,
  formatDaysLabel,
  type SeasonCycle,
} from '../lib/engagement';
import {
  formatPortalDateTime,
  pickText,
  pointsCategoryLabel,
  roleLabel,
  tierLabel,
  useLang,
} from '../lib/i18n';
import {
  buildBatchSubmitLabel,
  computeSelectAllVisible,
  extractPointsBatchTag,
  filterMembersForPoints,
  formatSelectedMembersCount,
  type BatchPointsResult,
} from '../lib/pointsBatch';
import {
  calculateTier,
  canAwardPoints,
  formatMembersCount,
} from '../lib/rbac';
import {
  isManagementLeader,
  LEADERBOARD_TAB_STORAGE_KEY,
  splitLeaderboardMembers,
  type LeaderboardPool,
} from '../lib/permissions';
import { batchAwardPointsSchema } from '../lib/validation';
import { getBadgeColorClass, getMemberBadges } from '../lib/gamification';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { renderBadgeIcon } from './ExecutiveGamificationTab';

export const PointsLeaderboardView: React.FC = () => {
  const { currentUser, members, pointsLedger, ideas, featuredIdeas, awardPointsBatch, engagementConfig } = usePortal();
  const isAdmin = canAwardPoints(currentUser);
  const canViewManagementLeaderboard = isManagementLeader(currentUser);
  const lang = useLang();
  const isEn = lang === 'en';
  const [seasonCycle, setSeasonCycle] = useState<SeasonCycle>('all');
  const [leaderboardTab, setLeaderboardTab] = useState<LeaderboardPool>(() => {
    if (!canViewManagementLeaderboard || typeof window === 'undefined') return 'team';
    try {
      const saved = window.sessionStorage.getItem(LEADERBOARD_TAB_STORAGE_KEY);
      return saved === 'management' ? 'management' : 'team';
    } catch {
      return 'team';
    }
  });

  const activeLeaderboardTab: LeaderboardPool = canViewManagementLeaderboard
    ? leaderboardTab
    : 'team';

  const handleTabChange = (nextTab: LeaderboardPool) => {
    setLeaderboardTab(nextTab);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(LEADERBOARD_TAB_STORAGE_KEY, nextTab);
      } catch {
        // Ignore storage errors in private browsing
      }
    }
  };

  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [mode, setMode] = useState<'add' | 'deduct'>('add');
  const [amount, setAmount] = useState('100');
  const [category, setCategory] = useState<string>(POINTS_CATEGORIES[0]);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [batchReport, setBatchReport] = useState<BatchPointsResult | null>(null);

  const memberLookup = useMemo(() => {
    const map = new Map<string, (typeof members)[number]>();
    for (const member of members) {
      map.set(member.uid, member);
    }
    return map;
  }, [members]);

  const activeSelectedIds = useMemo(
    () => selectedUserIds.filter((uid) => memberLookup.has(uid)),
    [selectedUserIds, memberLookup]
  );

  const selectedIdSet = useMemo(
    () => new Set(activeSelectedIds),
    [activeSelectedIds]
  );

  const filteredMembers = useMemo(
    () =>
      filterMembersForPoints(members, memberSearch, (role) =>
        roleLabel(role as (typeof members)[number]['role'], lang)
      ),
    [members, memberSearch, lang]
  );

  const toggleMemberSelection = (uid: string) => {
    setFormError('');
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSelectAllVisible = () => {
    if (filteredMembers.length === 0) return;
    setFormError('');
    setSelectedUserIds((prev) =>
      computeSelectAllVisible(
        prev.filter((id) => memberLookup.has(id)),
        filteredMembers.map((m) => m.uid)
      )
    );
  };

  const handleClearSelection = () => {
    setSelectedUserIds([]);
  };

  const { teamMembers, managementLeaders } = useMemo(
    () => splitLeaderboardMembers(members),
    [members]
  );

  const activePoolMembers =
    activeLeaderboardTab === 'management' ? managementLeaders : teamMembers;

  const seasonData = useMemo(
    () =>
      computeSeasonLeaderboard({
        cycle: seasonCycle,
        members: activePoolMembers,
        pointsLedger,
        ideas,
        featuredIdeas,
      }),
    [seasonCycle, activePoolMembers, pointsLedger, ideas, featuredIdeas]
  );
  const leaderboard = seasonData.rows;

  const handleAwardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');
    setBatchReport(null);

    if (activeSelectedIds.length === 0) {
      setFormError(
        pickText(
          lang,
          'اختر عضواً واحداً على الأقل من القائمة.',
          'Select at least one member from the list.'
        )
      );
      return;
    }

    const rawNum = Number.parseInt(amount, 10);
    if (!Number.isFinite(rawNum) || rawNum <= 0) {
      setFormError(
        pickText(
          lang,
          'أدخل عدداً صحيحاً موجباً للنقاط.',
          'Enter a valid positive integer for points.'
        )
      );
      return;
    }
    const delta = mode === 'add' ? Math.abs(rawNum) : -Math.abs(rawNum);

    const parsed = batchAwardPointsSchema.safeParse({
      targetUserIds: activeSelectedIds,
      delta,
      category,
      reason,
    });

    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ||
          pickText(lang, 'تحقق من الحقول المدخلة.', 'Please check your input fields.')
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await awardPointsBatch(parsed.data);
      if (result.globalError) {
        setFormError(result.globalError);
        return;
      }
      setBatchReport(result);
      if (result.failed.length === 0) {
        setReason('');
        setAmount('100');
        setSelectedUserIds([]);
        setMemberSearch('');
      } else if (result.succeeded.length > 0) {
        // Keep only failed members selected so the admin can review or retry immediately
        setSelectedUserIds(result.failed.map((f) => f.uid));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">
          {pickText(lang, 'نظام النقاط ولوحة الصدارة', 'Points & Leaderboard')}
        </h2>
        <p className="text-sm text-[#A1A1AA]">
          {pickText(
            lang,
            'ترتيب أعضاء وكالة ساجب وسجل النقاط الرسمي غير القابل للتعديل. منح أو خصم النقاط مخصص للأدمن فقط.',
            'Member rankings and the immutable official points ledger. Only admins can award or deduct points.'
          )}
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Leaderboard */}
        <section className={`${isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'} sagb-panel rounded-xl overflow-hidden`}>
          <div className="px-6 py-4 border-b border-white/[0.08] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#8A0B0B] shrink-0" />
                  <span>
                    {activeLeaderboardTab === 'management'
                      ? pickText(lang, 'متصدرو إدارة ساجب', 'SAGB Management Leaderboard')
                      : pickText(lang, 'متصدرو فريق ساجب', 'SAGB Team Leaderboard')}
                  </span>
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA] mt-0.5 tabular-nums">
                  <span>{isEn ? seasonData.info.labelEn : seasonData.info.labelAr}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isEn ? `${leaderboard.length} members` : formatMembersCount(leaderboard.length)}
                  </span>
                  {seasonCycle !== 'all' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="w-3 h-3" />
                        {pickText(
                          lang,
                          `متبقٍ ${formatDaysLabel(seasonData.info.daysRemaining, lang)}`,
                          `${formatDaysLabel(seasonData.info.daysRemaining, lang)} left`
                        )}
                      </span>
                    </>
                  )}
                </div>
                {engagementConfig.seasonRewardLabel && (
                  <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold">
                    <Gift className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {pickText(lang, 'مكافأة الموسم:', 'Season Reward:')}{' '}
                      {engagementConfig.seasonRewardLabel}
                    </span>
                  </div>
                )}
              </div>

              <div
                role="tablist"
                aria-label={pickText(lang, 'دورة لوحة الصدارة', 'Leaderboard season cycle')}
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0F0F13] border border-white/[0.08] self-start sm:self-auto"
              >
                {(
                  [
                    { id: 'all', ar: 'كل الأوقات', en: 'All-Time' },
                    { id: 'monthly', ar: 'شهري', en: 'Monthly' },
                    { id: 'biweekly', ar: 'نصف شهري', en: 'Bi-Weekly' },
                  ] as const
                ).map((tab) => {
                  const active = seasonCycle === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSeasonCycle(tab.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'sagb-btn-red text-white'
                          : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {isEn ? tab.en : tab.ar}
                    </button>
                  );
                })}
              </div>
            </div>

            {canViewManagementLeaderboard && (
              <div
                role="tablist"
                aria-label={pickText(lang, 'تصنيف لوحة الصدارة', 'Leaderboard pool')}
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0F0F13] border border-white/[0.08]"
              >
                {(
                  [
                    {
                      id: 'team',
                      ar: `متصدرو الفريق (${teamMembers.length})`,
                      en: `Team Members (${teamMembers.length})`,
                    },
                    {
                      id: 'management',
                      ar: `متصدرو الإدارة (${managementLeaders.length})`,
                      en: `Management (${managementLeaders.length})`,
                    },
                  ] as const
                ).map((tab) => {
                  const active = activeLeaderboardTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleTabChange(tab.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'sagb-btn-red text-white'
                          : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {isEn ? tab.en : tab.ar}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/[0.06] text-xs text-zinc-400">
                  <th className={`py-3 px-5 font-semibold ${isEn ? 'text-left' : 'text-right'}`}>#</th>
                  <th className={`py-3 px-4 font-semibold ${isEn ? 'text-left' : 'text-right'}`}>
                    {pickText(lang, 'العضو', 'Member')}
                  </th>
                  <th className={`py-3 px-4 font-semibold hidden sm:table-cell ${isEn ? 'text-left' : 'text-right'}`}>
                    {pickText(lang, 'الرتبة', 'Tier')}
                  </th>
                  <th className={`py-3 px-5 font-semibold ${isEn ? 'text-right' : 'text-left'}`}>
                    {seasonCycle === 'all'
                      ? pickText(lang, 'النقاط', 'Points')
                      : pickText(lang, 'نقاط الموسم', 'Season Pts')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {leaderboard.map(({ member, score, featuredCount }, idx) => {
                  const tier = calculateTier(member.points);
                  return (
                    <tr
                      key={member.uid}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3.5 px-5 font-mono font-bold text-zinc-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-start gap-3">
                          <AvatarWithFlame
                            member={member}
                            name={member.displayName}
                            src={member.photoURL}
                            uid={member.uid}
                            previewMeta={{ role: member.role, title: member.title }}
                            size="sm"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-white truncate">{member.displayName}</span>
                              {featuredCount > 0 && (
                                <span
                                  title={pickText(
                                    lang,
                                    `لديه ${featuredCount} فكرة ضمن أبرز الأفكار (تقرير PDF)`,
                                    `${featuredCount} idea(s) saved in Featured PDF report`
                                  )}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/12 text-[10px] font-extrabold text-amber-300 shrink-0"
                                >
                                  <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                  <span>{pickText(lang, 'مُدرج في PDF', 'Featured PDF')}</span>
                                </span>
                              )}
                              {getMemberBadges(member, engagementConfig.badges)
                                .slice(0, 2)
                                .map((badge) => (
                                  <span
                                    key={badge.id}
                                    title={badge.description}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${getBadgeColorClass(badge.color)}`}
                                  >
                                    {renderBadgeIcon(badge.icon, 'w-2.5 h-2.5 shrink-0')}
                                    <span>{badge.label}</span>
                                  </span>
                                ))}
                            </div>
                            <MaroonBadgeStrip member={member} maxBadges={2} compact />
                            <div className="text-xs text-[#A1A1AA] truncate">
                              {member.title} · {roleLabel(member.role, lang)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-semibold hidden sm:table-cell ${tier.colorClass}`}>
                        {tierLabel(tier.id, lang, tier.label)}
                      </td>
                      <td className={`py-3.5 px-5 font-mono font-bold text-white tabular-nums ${isEn ? 'text-right' : 'text-left'}`}>
                        {seasonCycle === 'all' ? score : score > 0 ? `+${score}` : score}
                      </td>
                    </tr>
                  );
                })}
                {leaderboard.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 px-6 text-center text-sm text-[#A1A1AA]">
                      {activeLeaderboardTab === 'management'
                        ? pickText(
                            lang,
                            'لا يوجد قياديون مسجلون في هذه اللوحة حالياً.',
                            'No management leaders in this leaderboard yet.'
                          )
                        : pickText(
                            lang,
                            'لا يوجد أعضاء فريق في هذه اللوحة حالياً.',
                            'No team members in this leaderboard yet.'
                          )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Admin Award/Deduct Form */}
        {isAdmin && (
          <section className="lg:col-span-5 sagb-panel rounded-xl p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Award className="w-4 h-4 text-[#8A0B0B]" />
              <span>{pickText(lang, 'تعديل رصيد النقاط', 'Adjust Points')}</span>
            </h3>

            <form onSubmit={handleAwardSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0F0F13] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setMode('add')}
                  className={`py-2 text-xs font-bold rounded-md flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    mode === 'add'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'منح نقاط', 'Award Points')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('deduct')}
                  className={`py-2 text-xs font-bold rounded-md flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    mode === 'deduct'
                      ? 'bg-red-500/20 text-red-300 border border-red-500/35'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'خصم نقاط', 'Deduct Points')}</span>
                </button>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="pts-member-search"
                    className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5"
                  >
                    <Users className="w-3.5 h-3.5 text-[#8A0B0B] shrink-0" />
                    <span>{pickText(lang, 'الأعضاء المستهدفون', 'Target Members')}</span>
                  </label>
                  <span
                    aria-live="polite"
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md border tabular-nums ${
                      activeSelectedIds.length > 0
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        : 'bg-[#0F0F13] text-[#A1A1AA] border-white/[0.08]'
                    }`}
                  >
                    {formatSelectedMembersCount(activeSelectedIds.length, lang)}
                  </span>
                </div>

                {/* Selected member chips */}
                {activeSelectedIds.length > 0 && (
                  <div
                    aria-label={pickText(lang, 'الأعضاء المحددون', 'Selected members')}
                    className="flex flex-wrap gap-1.5 p-2 rounded-lg bg-[#0F0F13] border border-white/[0.08] max-h-28 overflow-y-auto"
                  >
                    {activeSelectedIds.map((uid) => {
                      const member = memberLookup.get(uid);
                      if (!member) return null;
                      return (
                        <span
                          key={uid}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/[0.06] border border-white/[0.1] text-[11px] font-bold text-white"
                        >
                          <span className="max-w-[160px] truncate">{member.displayName}</span>
                          <button
                            type="button"
                            onClick={() => toggleMemberSelection(uid)}
                            aria-label={pickText(
                              lang,
                              `إزالة ${member.displayName}`,
                              `Remove ${member.displayName}`
                            )}
                            className="p-0.5 rounded hover:bg-red-500/20 text-[#A1A1AA] hover:text-red-300 cursor-pointer transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Search + Quick Actions */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className={`w-3.5 h-3.5 text-[#A1A1AA] absolute top-1/2 -translate-y-1/2 pointer-events-none ${isEn ? 'left-3' : 'right-3'}`} />
                    <input
                      id="pts-member-search"
                      type="text"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder={pickText(
                        lang,
                        'ابحث بالاسم أو الدور أو المسمى...',
                        'Search by name, role, or title...'
                      )}
                      className={`w-full py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:border-[#630404] ${
                        isEn ? 'pl-9 pr-8' : 'pr-9 pl-8'
                      }`}
                    />
                    {memberSearch && (
                      <button
                        type="button"
                        onClick={() => setMemberSearch('')}
                        aria-label={pickText(lang, 'مسح البحث', 'Clear search')}
                        className={`p-1 rounded text-[#A1A1AA] hover:text-white absolute top-1/2 -translate-y-1/2 cursor-pointer ${
                          isEn ? 'right-2' : 'left-2'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllVisible}
                      disabled={filteredMembers.length === 0 || submitting}
                      className="px-2.5 py-1.5 rounded-md border border-white/[0.1] bg-[#0F0F13] hover:bg-white/[0.04] disabled:opacity-50 disabled:cursor-not-allowed text-[11px] font-bold text-zinc-300 hover:text-white transition-colors cursor-pointer"
                    >
                      {pickText(
                        lang,
                        `تحديد الكل (الظاهر بعد البحث: ${filteredMembers.length})`,
                        `Select all visible (${filteredMembers.length})`
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      disabled={activeSelectedIds.length === 0 || submitting}
                      className="px-2.5 py-1.5 rounded-md border border-white/[0.1] bg-[#0F0F13] hover:bg-red-500/15 disabled:opacity-50 disabled:cursor-not-allowed text-[11px] font-bold text-zinc-300 hover:text-red-300 transition-colors cursor-pointer"
                    >
                      {pickText(lang, 'إلغاء التحديد', 'Clear selection')}
                    </button>
                  </div>
                </div>

                {/* Checkbox list */}
                <div
                  role="group"
                  aria-label={pickText(lang, 'قائمة اختيار الأعضاء', 'Members selection list')}
                  className="max-h-60 overflow-y-auto rounded-lg bg-[#0F0F13] border border-white/[0.1] divide-y divide-white/[0.06]"
                >
                  {filteredMembers.length === 0 ? (
                    <div className="py-6 px-4 text-center text-xs text-[#A1A1AA]">
                      {pickText(
                        lang,
                        'لا يوجد أعضاء مطابقون لعبارة البحث.',
                        'No members match your search query.'
                      )}
                    </div>
                  ) : (
                    filteredMembers.map((m) => {
                      const checked = selectedIdSet.has(m.uid);
                      return (
                        <label
                          key={m.uid}
                          className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                            checked ? 'bg-emerald-500/10' : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMemberSelection(m.uid)}
                            className="sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              checked
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-white/[0.14] bg-transparent'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-white leading-snug break-words">
                              {m.displayName} -{' '}
                              <span className="font-mono font-semibold text-zinc-300 tabular-nums">
                                {m.points} {pickText(lang, 'نقطة', 'pts')}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#A1A1AA] truncate">
                              {m.title} · {roleLabel(m.role, lang)}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pts-amount" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    {pickText(lang, 'عدد النقاط', 'Points Amount')}
                  </label>
                  <input
                    id="pts-amount"
                    type="number"
                    min={1}
                    max={5000}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm font-mono tabular-nums text-white focus:border-[#630404]"
                  />
                </div>
                <div>
                  <label htmlFor="pts-cat" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    {pickText(lang, 'التصنيف', 'Category')}
                  </label>
                  <select
                    id="pts-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#630404]"
                  >
                    {POINTS_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {pointsCategoryLabel(c, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="pts-reason" className="block text-xs font-semibold text-zinc-300">
                    {pickText(lang, 'السبب والملاحظة (إلزامي)', 'Reason / Note (Required)')}
                  </label>
                  <span className="text-[11px] text-[#A1A1AA] font-mono tabular-nums">
                    {reason.trim().length}/400
                  </span>
                </div>
                <textarea
                  id="pts-reason"
                  rows={3}
                  maxLength={400}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={pickText(
                    lang,
                    'اكتب السبب الواضح الذي سيظهر في سجل الأعضاء المحددين...',
                    'Write a clear reason shown in the selected members log...'
                  )}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404] resize-none"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-red-500/12 border border-red-500/35 text-xs font-semibold text-red-300"
                >
                  {formError}
                </div>
              )}

              {batchReport && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`p-3 rounded-lg border space-y-2 text-xs ${
                    batchReport.failed.length === 0
                      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                      : batchReport.succeeded.length > 0
                      ? 'bg-amber-500/12 border-amber-500/35 text-amber-300'
                      : 'bg-red-500/12 border-red-500/35 text-red-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {batchReport.failed.length === 0 ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-bold">
                          {batchReport.failed.length === 0
                            ? pickText(
                                lang,
                                `تم تنفيذ الدفعة بنجاح: نجح لـ ${batchReport.succeeded.length}`,
                                `Batch completed: ${batchReport.succeeded.length} succeeded`
                              )
                            : pickText(
                                lang,
                                `نتيجة الدفعة: نجح لـ ${batchReport.succeeded.length}، فشل لـ ${batchReport.failed.length}`,
                                `Batch result: ${batchReport.succeeded.length} succeeded, ${batchReport.failed.length} failed`
                              )}
                        </div>
                        {batchReport.batchId && (
                          <div className="text-[11px] font-mono opacity-85 mt-0.5 tabular-nums">
                            {pickText(lang, 'مرجع الدفعة:', 'Batch ref:')} {batchReport.batchId}
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBatchReport(null)}
                      aria-label={pickText(lang, 'إغلاق التقرير', 'Dismiss report')}
                      className="p-0.5 rounded hover:bg-white/[0.08] cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {batchReport.failed.length > 0 && (
                    <ul className="space-y-1 pt-1 border-t border-white/[0.08]">
                      {batchReport.failed.map((item) => (
                        <li key={item.uid} className="leading-snug">
                          <span className="font-bold">{item.displayName}:</span>{' '}
                          <span>{item.error || pickText(lang, 'تعذّر التنفيذ.', 'Failed.')}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || activeSelectedIds.length === 0}
                className="sagb-btn-red sagb-btn-sheen sagb-cta-glow w-full py-2.5 px-5 rounded-lg disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-sm cursor-pointer"
              >
                {buildBatchSubmitLabel(mode, activeSelectedIds.length, submitting, lang)}
              </button>
            </form>
          </section>
        )}
      </div>

      {/* Immutable Ledger */}
      <section className="sagb-panel rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <h3 className="text-base font-bold text-white">
            {pickText(lang, 'السجل الرسمي للنقاط', 'Official Points Ledger')}
          </h3>
          <span className="text-xs text-[#A1A1AA]">
            {pickText(lang, 'غير قابل للتعديل أو الحذف', 'Immutable record')}
          </span>
        </div>
        <div className="divide-y divide-white/[0.06]">
          {pointsLedger.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#A1A1AA]">
              {pickText(lang, 'لا توجد حركات نقاط مسجلة حتى الآن.', 'No points entries yet.')}
            </div>
          ) : (
            pointsLedger.map((entry) => {
              const batchRef = extractPointsBatchTag(entry.reason);
              return (
                <div
                  key={entry.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white">
                      {entry.targetUserName} — <span className="font-normal text-zinc-300">{entry.reason}</span>
                    </div>
                    <div className="text-xs text-[#A1A1AA] mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      <span>{pointsCategoryLabel(entry.category, lang)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {pickText(lang, 'بواسطة', 'By')} {entry.actorName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatPortalDateTime(entry.createdAt, lang)}</span>
                      {batchRef && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-white/[0.1] bg-[#0F0F13] text-[10px] font-mono text-zinc-300 tabular-nums">
                          {pickText(lang, 'دفعة', 'Batch')} {batchRef}
                        </span>
                      )}
                    </div>
                  </div>
                  <span
                    className={`font-mono text-base font-bold tabular-nums shrink-0 ${
                      entry.delta >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
