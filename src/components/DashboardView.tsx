import React from 'react';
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
import {
  calculateTier,
  canAccessDepartment,
  formatApprovedIdeasCount,
  formatArabicDate,
  formatMembersCount,
  isAdminUser,
  roleLabelArabic,
} from '../lib/rbac';
import type { AppRoute, DepartmentSlug } from '../types/sagb';
import { Avatar } from './Avatar';

const DEPT_ICONS: Record<DepartmentSlug, React.FC<{ className?: string }>> = {
  management: Building2,
  planning: CalendarClock,
  ideas: Lightbulb,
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

  if (!currentUser) return null;

  const isAdmin = isAdminUser(currentUser);
  const myTier = calculateTier(currentUser.points);
  const totalPointsAwarded = pointsLedger.reduce(
    (sum, entry) => (entry.delta > 0 ? sum + entry.delta : sum),
    0
  );
  const topMembers = [...members].sort((a, b) => b.points - a.points).slice(0, 4);

  const primaryAction: { label: string; route: AppRoute } = isAdmin
    ? { label: 'إدارة الصلاحيات', route: 'admin-roles' }
    : canAccessDepartment(currentUser, 'ideas')
    ? { label: 'إرسال فكرة جديدة', route: 'dept-ideas' }
    : { label: 'عرض الملف الشخصي', route: 'profile' };

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#A1A1AA] mb-1">
            مرحباً {currentUser.displayName} · {roleLabelArabic(currentUser.role)}
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            ملخص قيادة وكالة ساجب
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setActiveRoute(primaryAction.route)}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] text-white text-sm font-bold sagb-cta-glow transition-all cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          {isAdmin ? <Shield className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{primaryAction.label}</span>
        </button>
      </div>

      {/* Live Pending Join Requests Banner for Admin */}
      {isAdmin && pendingRequestsCount > 0 && (
        <section className="sagb-panel rounded-xl p-5 border-[#E50914]/50 bg-[#191114] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-[#E50914]/20 border border-[#E50914]/40 flex items-center justify-center text-[#FF1E2D] shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">
                لديك {pendingRequestsCount === 1 ? 'طلب انضمام واحد' : `${pendingRequestsCount} طلبات انضمام`} بانتظار المراجعة
              </h3>
              <p className="text-xs text-zinc-300 mt-0.5">
                حدّد الرتبة والأقسام المصرح بها والنقاط الابتدائية لتفعيل حساب العضو الجديد.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveRoute('admin-requests')}
            className="px-4 py-2 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] text-white text-xs font-bold cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            مراجعة الطلبات
          </button>
        </section>
      )}

      {/* 4-Column KPI Strip */}
      <section aria-label="المؤشرات الرئيسية" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="sagb-panel rounded-xl p-5">
          <div className="text-xs font-medium text-[#A1A1AA] mb-2">الأعضاء النشطون</div>
          <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-white">
            {members.length}
          </div>
          <div className="text-xs text-zinc-500 mt-1">مسجلون في البوابة</div>
        </div>
        <div className="sagb-panel rounded-xl p-5">
          <div className="text-xs font-medium text-[#A1A1AA] mb-2">إجمالي الأفكار</div>
          <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-white">
            {ideas.length}
          </div>
          <div className="text-xs text-zinc-500 mt-1">
            {formatApprovedIdeasCount(ideas.filter((i) => i.status === 'approved').length)}
          </div>
        </div>
        <div className="sagb-panel rounded-xl p-5">
          <div className="text-xs font-medium text-[#A1A1AA] mb-2">النقاط الممنوحة</div>
          <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#FF1E2D]">
            {totalPointsAwarded}
          </div>
          <div className="text-xs text-zinc-500 mt-1">موثقة في السجل الرسمي</div>
        </div>
        <div className="sagb-panel rounded-xl p-5">
          <div className="text-xs font-medium text-[#A1A1AA] mb-2">نقاطي ورتبتي</div>
          <div className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-white">
            {currentUser.points}
          </div>
          <div className={`text-xs font-semibold mt-1 ${myTier.colorClass}`}>{myTier.label}</div>
        </div>
      </section>

      {/* Accessible Departments */}
      <section aria-label="الأقسام الداخلية" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="text-lg font-bold text-white">الأقسام التشغيلية</h3>
          <span className="text-xs text-[#A1A1AA]">
            تظهر صلاحيات الدخول وفق إعدادات الإدارة
          </span>
        </div>
        <div className="grid md:grid-cols-3 gap-4">
          {departments.map((dept) => {
            const Icon = DEPT_ICONS[dept.slug];
            const allowed = canAccessDepartment(currentUser, dept.slug);
            const deptMembersCount = members.filter(
              (m) => m.role === 'admin' || m.departmentIds.includes(dept.slug)
            ).length;
            const headNames = dept.headIds
              .map((id) => members.find((m) => m.uid === id)?.displayName)
              .filter(Boolean)
              .join('، ');

            return (
              <button
                key={dept.id}
                type="button"
                disabled={!allowed}
                onClick={() => allowed && setActiveRoute(`dept-${dept.slug}` as AppRoute)}
                className={`text-right sagb-panel rounded-xl p-6 flex flex-col justify-between min-h-[190px] ${
                  allowed
                    ? 'sagb-panel-hover cursor-pointer'
                    : 'opacity-55 cursor-not-allowed'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 rounded-lg bg-[#0F0F13] border border-white/[0.08] flex items-center justify-center text-[#FF1E2D]">
                      <Icon className="w-5 h-5" />
                    </div>
                    {allowed ? (
                      <ArrowLeft className="w-4 h-4 text-zinc-500" />
                    ) : (
                      <Lock className="w-4 h-4 text-zinc-500" />
                    )}
                  </div>
                  <h4 className="text-lg font-bold text-white mb-1.5">{dept.name}</h4>
                  <p className="text-sm text-[#A1A1AA] leading-relaxed">{dept.description}</p>
                </div>
                <div className="pt-4 mt-4 border-t border-white/[0.06] flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span className="tabular-nums">{formatMembersCount(deptMembersCount)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">
                    {headNames ? `المدير: ${headNames}` : 'دون مدير معين'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Two-column lower grid: Activity Feed & Top Leaderboard */}
      <section className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 sagb-panel rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-lg font-bold text-white">أحدث النشاطات</h3>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveRoute('dept-management')}
                className="text-xs font-semibold text-[#FF1E2D] hover:text-red-300 cursor-pointer"
              >
                سجل التدقيق الكامل
              </button>
            )}
          </div>
          <div className="divide-y divide-white/[0.06]">
            {(isAdmin ? auditLogs : pointsLedger).slice(0, 5).map((entry) => {
              const isAudit = 'action' in entry;
              return (
                <div key={entry.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">
                      {isAudit ? entry.summary : `${entry.targetUserName} — ${entry.reason}`}
                    </div>
                    <div className="text-xs text-[#A1A1AA] mt-0.5">
                      بواسطة {entry.actorName} · {isAudit ? entry.targetName : entry.category}
                    </div>
                  </div>
                  <span className="text-xs text-zinc-500 whitespace-nowrap shrink-0 tabular-nums">
                    {formatArabicDate(entry.createdAt)}
                  </span>
                </div>
              );
            })}
            {(isAdmin ? auditLogs : pointsLedger).length === 0 && (
              <div className="py-8 text-center text-sm text-[#A1A1AA]">
                {isAdmin
                  ? 'ستظهر هنا آخر الإجراءات الإدارية وسجل التدقيق تلقائياً.'
                  : 'ستظهر هنا حركة النقاط والإنجازات الخاصة بك.'}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 sagb-panel rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#FF1E2D]" />
              <span>لوحة الصدارة</span>
            </h3>
            <button
              type="button"
              onClick={() => setActiveRoute('admin-points')}
              className="text-xs font-semibold text-[#FF1E2D] hover:text-red-300 cursor-pointer"
            >
              عرض الكل
            </button>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {topMembers.map((member, index) => (
              <div key={member.uid} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-sm font-bold text-zinc-500 w-5 text-center tabular-nums">
                    {index + 1}
                  </span>
                  <Avatar name={member.displayName} src={member.photoURL} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">{member.displayName}</div>
                    <div className="text-xs text-[#A1A1AA] truncate">{member.title}</div>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-white tabular-nums shrink-0">
                  {member.points}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
