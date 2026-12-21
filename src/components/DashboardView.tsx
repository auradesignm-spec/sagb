import React from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Lightbulb,
  Lock,
  Plus,
  Shield,
  Trophy,
  UserPlus,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { pickText, useLang } from '../lib/i18n';
import {
  calculateTier,
  canAccessDepartment,
  formatApprovedIdeasCount,
  formatArabicDate,
  formatMembersCount,
  isAdminUser,
  isDepartmentHead,
  roleLabelArabic,
} from '../lib/rbac';
import type { AppRoute, DepartmentSlug } from '../types/sagb';
import { Avatar } from './Avatar';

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
  if (!currentUser) return null;

  const isAdmin = isAdminUser(currentUser);
  const myTier = calculateTier(currentUser.points);
  const totalPointsAwarded = pointsLedger.reduce(
    (sum, entry) => (entry.delta > 0 ? sum + entry.delta : sum),
    0
  );
  const topMembers = [...members].sort((a, b) => b.points - a.points).slice(0, 4);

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
      hint: myTier.label,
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
            {roleLabelArabic(currentUser.role)}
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
                لديك{' '}
                {pendingRequestsCount === 1
                  ? 'طلب انضمام واحد'
                  : `${pendingRequestsCount} طلبات انضمام`}{' '}
                بانتظار المراجعة
              </h3>
              <p className="text-xs text-[var(--text)] opacity-75 mt-0.5">
                حدّد الرتبة والأقسام المصرح بها والنقاط الابتدائية لتفعيل حساب العضو الجديد.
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
            مراجعة الطلبات
          </motion.button>
        </motion.section>
      )}

      {/* 4-Column KPI Strip */}
      <section aria-label="المؤشرات الرئيسية" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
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
            const deptMembersCount = members.filter(
              (m) =>
                m.role === 'admin' ||
                m.departmentIds.includes(dept.slug) ||
                m.headDepartmentIds.includes(dept.slug)
            ).length;
            const headNames = dept.headIds
              .map((id) => members.find((m) => m.uid === id)?.displayName)
              .filter(Boolean)
              .join(isEn ? ', ' : '، ');

            return (
              <motion.button
                key={dept.id}
                type="button"
                custom={idx + 2}
                variants={cardVariants}
                initial="hidden"
                animate="show"
                whileTap={allowed ? { scale: 0.98 } : undefined}
                disabled={!allowed}
                onClick={() => allowed && setActiveRoute(`dept-${dept.slug}` as AppRoute)}
                className={`group ${isEn ? 'text-left' : 'text-right'} sagb-panel rounded-xl p-6 flex flex-col justify-between min-h-[190px] ${
                  allowed ? 'sagb-panel-hover cursor-pointer' : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center transition-transform duration-200 ${
                        allowed
                          ? 'bg-[#630404] text-white shadow-lg shadow-[#630404]/30 group-hover:scale-110 group-hover:-rotate-3'
                          : 'border border-[var(--border)] text-[var(--text)] opacity-60'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    {allowed ? (
                      <div className="flex items-center gap-2">
                        {isDeptHead && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-[#630404]/15 text-[#630404] border border-[#630404]/35">
                            {isAdmin
                              ? pickText(lang, 'أدمن', 'Admin')
                              : pickText(lang, 'صلاحية كاملة', 'Full Access')}
                          </span>
                        )}
                        <ArrowLeft className="w-4 h-4 text-[#630404] sagb-dir-arrow transition-transform duration-200 group-hover:-translate-x-1.5" />
                      </div>
                    ) : (
                      <Lock className="w-4 h-4 text-[var(--text)] opacity-50" />
                    )}
                  </div>
                  <h4 className="text-lg font-extrabold text-[var(--text)] mb-1.5">{dept.name}</h4>
                  <p className="text-sm text-[var(--text)] opacity-75 leading-relaxed">
                    {dept.description}
                  </p>
                </div>
                <div className="pt-4 mt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2 text-xs text-[var(--text)] opacity-65">
                  <span className="tabular-nums">
                    {isEn ? `${deptMembersCount} members` : formatMembersCount(deptMembersCount)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">
                    {headNames
                      ? `${pickText(lang, 'المدير:', 'Head:')} ${headNames}`
                      : pickText(lang, 'دون مدير معين', 'No head assigned')}
                  </span>
                </div>
              </motion.button>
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
                      بواسطة {entry.actorName} · {isAudit ? entry.targetName : entry.category}
                    </div>
                  </div>
                  <span className="text-xs text-[var(--text)] opacity-60 whitespace-nowrap shrink-0 tabular-nums">
                    {formatArabicDate(entry.createdAt)}
                  </span>
                </div>
              );
            })}
            {(isAdmin ? auditLogs : pointsLedger).length === 0 && (
              <div className="py-8 text-center text-sm text-[var(--text)] opacity-65">
                {isAdmin
                  ? 'ستظهر هنا آخر الإجراءات الإدارية وسجل التدقيق تلقائياً.'
                  : 'ستظهر هنا حركة النقاط والإنجازات الخاصة بك.'}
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
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-lg font-extrabold text-[var(--text)] flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#630404] sagb-float" />
              <span>{pickText(lang, 'لوحة الصدارة', 'Leaderboard')}</span>
            </h3>
            <button
              type="button"
              onClick={() => setActiveRoute('admin-points')}
              className="text-xs font-extrabold text-[#630404] hover:underline cursor-pointer"
            >
              {pickText(lang, 'عرض الكل', 'View All')}
            </button>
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
                  <Avatar name={member.displayName} src={member.photoURL} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--text)] truncate">
                      {member.displayName}
                    </div>
                    <div className="text-xs text-[var(--text)] opacity-65 truncate">
                      {member.title}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-sm font-extrabold text-[#630404] tabular-nums shrink-0">
                  {member.points}
                </span>
              </div>
            ))}
          </div>
        </motion.div>
      </section>
    </div>
  );
};
