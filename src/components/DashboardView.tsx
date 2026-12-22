import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Building2,
  CalendarClock,
  Lightbulb,
  Plus,
  Shield,
  Trophy,
  UserPlus,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  formatPortalDate,
  pickText,
  pointsCategoryLabel,
  roleLabel,
  tierLabel,
  useLang,
} from '../lib/i18n';
import {
  calculateTier,
  canAccessDepartment,
  formatApprovedIdeasCount,
  isAdminUser,
  isDepartmentHead,
} from '../lib/rbac';
import {
  isManagementLeader,
  LEADERBOARD_TAB_STORAGE_KEY,
  splitLeaderboardMembers,
  type LeaderboardPool,
} from '../lib/permissions';
import type { AppRoute, DepartmentSlug } from '../types/sagb';
import { ActiveChallengeBanner } from './ActiveChallengeBanner';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { DailyQuestsCard } from './DailyQuestsCard';
import { DepartmentCard } from './DepartmentCard';
import { LeadershipAnalyticsDashboard } from './LeadershipAnalyticsDashboard';

const DEPT_ICONS: Record<DepartmentSlug, React.FC<{ className?: string }>> = {
  management: Building2,
  planning: CalendarClock,
  ideas: Lightbulb,
};

const cardVariants = {
  hidden: { opacity: 0, y: 14 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.055, duration: 0.35, ease: [0.16, 1, 0.3, 1] as const },
  }),
};

export const DashboardView: React.FC = () => {
  const {
    currentUser,
    members,
    departments,
    ideas,
    pointsLedger,
    auditLogs,
    pendingRequestsCount,
    setActiveRoute,
  } = usePortal();

  const lang = useLang();
  const isEn = lang === 'en';
  const [leaderboardTab, setLeaderboardTab] = useState<LeaderboardPool>('team');
  const { teamMembers, managementLeaders } = useMemo(
    () => splitLeaderboardMembers(members),
    [members]
  );

  if (!currentUser) return null;

  const isAdmin = isAdminUser(currentUser);
  const canViewManagementLeaderboard = isManagementLeader(currentUser);
  const activeLeaderboardTab: LeaderboardPool = canViewManagementLeaderboard
    ? leaderboardTab
    : 'team';
  const activeLeaderboardPool =
    activeLeaderboardTab === 'management' ? managementLeaders : teamMembers;
  const topMembers = activeLeaderboardPool.slice(0, 4);

  const myTier = calculateTier(currentUser.points);
  const totalPointsAwarded = pointsLedger.reduce(
    (sum, entry) => (entry.delta > 0 ? sum + entry.delta : sum),
    0
  );

  const handleOpenFullLeaderboard = () => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(LEADERBOARD_TAB_STORAGE_KEY, activeLeaderboardTab);
      } catch {
        // Ignore storage errors in private browsing
      }
    }
    setActiveRoute('admin-points');
  };

  const primaryAction: { label: string; route: AppRoute } = isAdmin
    ? { label: pickText(lang, 'إدارة الصلاحيات', 'Manage Roles'), route: 'admin-roles' }
    : canAccessDepartment(currentUser, 'ideas')
    ? { label: pickText(lang, 'إرسال فكرة جديدة', 'Submit New Idea'), route: 'dept-ideas' }
    : { label: pickText(lang, 'عرض الملف الشخصي', 'View Profile'), route: 'profile' };

  const kpis = [
    {
      label: pickText(lang, 'الأعضاء النشطون', 'Active Members'),
      value: members.length,
      hint: pickText(lang, 'مسجلون في البوابة', 'Registered in portal'),
      accent: false,
    },
    {
      label: pickText(lang, 'إجمالي الأفكار', 'Total Ideas'),
      value: ideas.length,
      hint: isEn
        ? `${ideas.filter((i) => i.status === 'approved').length} approved`
        : formatApprovedIdeasCount(ideas.filter((i) => i.status === 'approved').length),
      accent: false,
    },
    {
      label: pickText(lang, 'النقاط الممنوحة', 'Points Awarded'),
      value: totalPointsAwarded,
      hint: pickText(lang, 'موثقة في السجل الرسمي', 'Logged in official ledger'),
      accent: true,
    },
    {
      label: pickText(lang, 'نقاطي ورتبتي', 'My Points & Tier'),
      value: currentUser.points,
      hint: tierLabel(myTier.id, lang, myTier.label),
      hintClass: myTier.colorClass,
      accent: false,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-4"
      >
        <div>
          <p className="text-sm text-[var(--text)] opacity-70 mb-1">
            {pickText(lang, 'مرحباً', 'Welcome')} {currentUser.displayName} ·{' '}
            {roleLabel(currentUser.role, lang)}
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text)]">
            {pickText(lang, 'ملخص قيادة وكالة ساجب', 'SAGB Leadership Overview')}
          </h2>
        </div>
        <motion.button
          type="button"
          whileHover={{ y: -2, scale: 1.02 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => setActiveRoute(primaryAction.route)}
          className={`sagb-btn-red sagb-btn-sheen sagb-cta-glow ${
            isAdmin ? '' : 'sagb-act-add'
          } inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto`}
        >
          {isAdmin ? <Shield className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{primaryAction.label}</span>
        </motion.button>
      </motion.div>

      {/* Live Pending Join Requests Banner for Admin */}
      {isAdmin && pendingRequestsCount > 0 && (
        <motion.section
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35 }}
          className="sagb-panel sagb-panel-hover rounded-xl p-5 border-[#630404]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#630404] text-white flex items-center justify-center shrink-0 sagb-pulse-dot">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[var(--text)]">
                {isEn
                  ? `You have ${pendingRequestsCount} pending join request${pendingRequestsCount === 1 ? '' : 's'}`
                  : `لديك ${pendingRequestsCount === 1 ? 'طلب انضمام واحد' : `${pendingRequestsCount} طلبات انضمام`} بانتظار المراجعة`}
              </h3>
              <p className="text-xs text-[var(--text)] opacity-75 mt-0.5">
                {pickText(
                  lang,
                  'حدّد الرتبة والأقسام المصرح بها والنقاط الابتدائية لتفعيل حساب العضو الجديد.',
                  'Assign role, authorized departments, and starting points to activate new members.'
                )}
              </p>
            </div>
          </div>
          <motion.button
            type="button"
            whileHover={{ y: -1, scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setActiveRoute('admin-requests')}
            className="sagb-btn-red sagb-btn-sheen px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            {pickText(lang, 'مراجعة الطلبات', 'Review Requests')}
          </motion.button>
        </motion.section>
      )}

      {/* Active Challenge Banner (only shown when enabled in Executive Suite) */}
      <ActiveChallengeBanner context="dashboard" />

      {/* Admin: Full Agency-Wide Performance Analytics Dashboard; Members: Compact Personal & Dept KPI Strip */}
      {isAdmin ? (
        <LeadershipAnalyticsDashboard />
      ) : (
        <>
          <section aria-label={pickText(lang, 'المؤشرات الرئيسية', 'Key Metrics')} className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {kpis.map((kpi, idx) => (
              <motion.div
                key={kpi.label}
                custom={idx}
                variants={cardVariants}
                initial="hidden"
                animate="show"
                className="sagb-panel sagb-panel-hover rounded-xl p-5"
              >
                <div className="text-xs font-bold text-[var(--text)] opacity-70 mb-2">{kpi.label}</div>
                <div
                  className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums ${
                    kpi.accent ? 'text-[#630404]' : 'text-[var(--text)]'
                  }`}
                >
                  {kpi.value}
                </div>
                <div
                  className={`text-xs mt-1 font-semibold ${
                    kpi.hintClass ? kpi.hintClass : 'text-[var(--text)] opacity-60'
                  }`}
                >
                  {kpi.hint}
                </div>
              </motion.div>
            ))}
          </section>

          <DailyQuestsCard />
        </>
      )}

      {/* Accessible Departments */}
      <section aria-label={pickText(lang, 'الأقسام الداخلية', 'Internal Departments')} className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="text-lg font-extrabold text-[var(--text)]">
            {pickText(lang, 'الأقسام التشغيلية', 'Operational Departments')}
          </h3>
          <span className="text-xs text-[var(--text)] opacity-65">
            {pickText(
              lang,
              'تظهر صلاحيات الدخول وفق إعدادات الإدارة',
              'Department access follows your assigned role & permissions'
            )}
          </span>
        </div>
        <div className="grid md:grid-cols-3 gap-4">
          {departments.map((dept, idx) => {
            const Icon = DEPT_ICONS[dept.slug];
            const allowed = canAccessDepartment(currentUser, dept.slug);
            const isDeptHead = isDepartmentHead(currentUser, dept.slug);
            const deptMembersCount = members.filter((m) =>
              canAccessDepartment(m, dept.slug)
            ).length;
            const headNames = dept.headIds
              .map((id) => members.find((m) => m.uid === id)?.displayName)
              .filter(Boolean)
              .join(isEn ? ', ' : '، ');

            return (
              <DepartmentCard
                key={dept.id}
                dept={dept}
                index={idx}
                icon={Icon}
                allowed={allowed}
                isDeptHead={isDeptHead}
                isAdmin={isAdmin}
                deptMembersCount={deptMembersCount}
                headNames={headNames}
                lang={lang}
                onSelect={() => allowed && setActiveRoute(`dept-${dept.slug}` as AppRoute)}
              />
            );
          })}
        </div>
      </section>

      {/* Two-column lower grid: Activity Feed & Top Leaderboard */}
      <section className="grid lg:grid-cols-12 gap-6">
        <motion.div
          custom={5}
          variants={cardVariants}
          initial="hidden"
          animate="show"
          className="lg:col-span-7 sagb-panel rounded-xl p-6"
        >
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-lg font-extrabold text-[var(--text)]">
              {pickText(lang, 'أحدث النشاطات', 'Recent Activity')}
            </h3>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveRoute('dept-management')}
                className="text-xs font-extrabold text-[#630404] hover:underline cursor-pointer"
              >
                {pickText(lang, 'سجل التدقيق الكامل', 'Full Audit Log')}
              </button>
            )}
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {(isAdmin ? auditLogs : pointsLedger).slice(0, 5).map((entry) => {
              const isAudit = 'action' in entry;
              return (
                <div
                  key={entry.id}
                  className="py-3.5 flex items-start justify-between gap-4 hover:bg-[var(--hover-bg)] px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--text)]">
                      {isAudit ? entry.summary : `${entry.targetUserName} — ${entry.reason}`}
                    </div>
                    <div className="text-xs text-[var(--text)] opacity-65 mt-0.5">
                      {pickText(lang, 'بواسطة', 'By')} {entry.actorName} ·{' '}
                      {isAudit ? entry.targetName : pointsCategoryLabel(entry.category, lang)}
                    </div>
                  </div>
                  <span className="text-xs text-[var(--text)] opacity-60 whitespace-nowrap shrink-0 tabular-nums">
                    {formatPortalDate(entry.createdAt, lang)}
                  </span>
                </div>
              );
            })}
            {(isAdmin ? auditLogs : pointsLedger).length === 0 && (
              <div className="py-8 text-center text-sm text-[var(--text)] opacity-65">
                {isAdmin
                  ? pickText(
                      lang,
                      'ستظهر هنا آخر الإجراءات الإدارية وسجل التدقيق تلقائياً.',
                      'Recent admin actions and audit logs will appear here automatically.'
                    )
                  : pickText(
                      lang,
                      'ستظهر هنا حركة النقاط والإنجازات الخاصة بك.',
                      'Your points activity and achievements will appear here.'
                    )}
              </div>
            )}
          </div>
        </motion.div>

        <motion.div
          custom={6}
          variants={cardVariants}
          initial="hidden"
          animate="show"
          className="lg:col-span-5 sagb-panel rounded-xl p-6"
        >
          <div className="space-y-3 mb-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-extrabold text-[var(--text)] flex items-center gap-2 min-w-0">
                <Trophy className="w-4 h-4 text-[#630404] sagb-float shrink-0" />
                <span className="truncate">
                  {activeLeaderboardTab === 'management'
                    ? pickText(lang, 'متصدرو إدارة ساجب', 'SAGB Management Leaders')
                    : pickText(lang, 'متصدرو فريق ساجب', 'SAGB Team Leaders')}
                </span>
              </h3>
              <button
                type="button"
                onClick={handleOpenFullLeaderboard}
                className="text-xs font-extrabold text-[#630404] hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                {pickText(lang, 'عرض الكل', 'View All')}
              </button>
            </div>

            {canViewManagementLeaderboard && (
              <div
                role="tablist"
                aria-label={pickText(lang, 'تصفية لوحة الصدارة', 'Leaderboard pool filter')}
                className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--hover-bg)] border border-[var(--border-subtle)]"
              >
                {(
                  [
                    { id: 'team', ar: 'متصدرو الفريق', en: 'Team Members' },
                    { id: 'management', ar: 'متصدرو الإدارة', en: 'Management' },
                  ] as const
                ).map((tab) => {
                  const active = activeLeaderboardTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setLeaderboardTab(tab.id)}
                      className={`py-1.5 px-2.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#630404] text-white shadow-sm'
                          : 'text-[var(--text)] opacity-70 hover:opacity-100'
                      }`}
                    >
                      {isEn ? tab.en : tab.ar}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {topMembers.map((member, index) => (
              <div
                key={member.uid}
                className="py-3 flex items-center justify-between gap-3 hover:bg-[var(--hover-bg)] px-2 -mx-2 rounded-lg transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`font-mono text-sm font-extrabold w-6 h-6 rounded-full flex items-center justify-center tabular-nums shrink-0 ${
                      index === 0
                        ? 'bg-[#630404] text-white shadow-sm shadow-[#630404]/40'
                        : 'text-[var(--text)] opacity-65'
                    }`}
                  >
                    {index + 1}
                  </span>
                  <AvatarWithFlame
                    member={member}
                    name={member.displayName}
                    src={member.photoURL}
                    uid={member.uid}
                    previewMeta={{ role: member.role, title: member.title }}
                    size="sm"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-bold text-[var(--text)] truncate">
                      {member.displayName}
                    </div>
                    <MaroonBadgeStrip member={member} maxBadges={2} compact />
                  </div>
                </div>
                <span className="font-mono text-sm font-extrabold text-[#630404] tabular-nums shrink-0">
                  {member.points}
                </span>
              </div>
            ))}
            {topMembers.length === 0 && (
              <div className="py-8 text-center text-sm text-[var(--text)] opacity-65">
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
              </div>
            )}
          </div>
        </motion.div>
      </section>

      {/* Compact Collapsible Daily Micro-Quests Strip for Admins */}
      {isAdmin && <DailyQuestsCard collapsible defaultExpanded={false} />}
    </div>
  );
};
