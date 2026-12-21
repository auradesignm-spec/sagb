import React from 'react';
import { Award, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { calculateTier, formatArabicDate, roleLabelArabic } from '../lib/rbac';
import { Avatar } from './Avatar';

export const ProfileView: React.FC = () => {
  const { currentUser, departments, tasks, pointsLedger } = usePortal();

  if (!currentUser) return null;

  const tier = calculateTier(currentUser.points);
  const myTasks = tasks.filter((t) => t.assigneeId === currentUser.uid);
  const myHistory = pointsLedger.filter((p) => p.targetUserId === currentUser.uid);
  const myDepartments = departments.filter(
    (d) => currentUser.role === 'admin' || currentUser.departmentIds.includes(d.id)
  );

  return (
    <div className="space-y-6">
      {/* Futuristic Player Card */}
      <section className="sagb-panel rounded-xl overflow-hidden relative">
        <div className="h-1.5 w-full bg-gradient-to-l from-[#E50914] via-[#FF1E2D]/60 to-transparent" />
        <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <Avatar
              name={currentUser.displayName}
              src={currentUser.photoURL}
              size="xl"
              className="border-[#E50914]/40"
            />
            <div>
              <div className="text-xs font-semibold text-[#FF1E2D] mb-1">
                {roleLabelArabic(currentUser.role)} · {tier.label}
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">
                {currentUser.displayName}
              </h2>
              <p className="text-sm text-[#A1A1AA] mb-3">{currentUser.title}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                <span>الأقسام المتاحة:</span>
                {myDepartments.length > 0 ? (
                  <span>{myDepartments.map((d) => d.name).join(' · ')}</span>
                ) : (
                  <span className="text-zinc-500">لم يتم تعيين أقسام بعد</span>
                )}
              </div>
            </div>
          </div>

          <div className="lg:w-80 shrink-0 space-y-2.5 bg-[#0F0F13] border border-white/[0.08] rounded-xl p-5">
            <div className="flex items-end justify-between">
              <span className="text-xs text-[#A1A1AA]">إجمالي النقاط</span>
              <span className="font-mono text-3xl font-extrabold tabular-nums text-white">
                {currentUser.points}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-[#E50914] transition-all duration-500"
                style={{ width: `${tier.progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className={tier.colorClass}>{tier.label}</span>
              <span className="font-mono tabular-nums">
                {tier.nextPoints ? `${tier.progressPercent}% / ${tier.nextPoints}` : 'أعلى مستوى'}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Points History */}
        <section className="lg:col-span-7 sagb-panel rounded-xl p-6">
          <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
            <Award className="w-4 h-4 text-[#FF1E2D]" />
            <span>سجل النقاط الشخصي</span>
          </h3>
          <div className="divide-y divide-white/[0.06]">
            {myHistory.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#A1A1AA]">
                لم يتم تسجيل نقاط على حسابك حتى الآن.
              </div>
            ) : (
              myHistory.map((item) => (
                <div key={item.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold text-white">{item.reason}</div>
                    <div className="text-xs text-[#A1A1AA] mt-0.5">
                      {item.category} · {item.actorName} ·{' '}
                      <span className="tabular-nums">{formatArabicDate(item.createdAt)}</span>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-base font-bold tabular-nums shrink-0 ${
                      item.delta >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {item.delta > 0 ? `+${item.delta}` : item.delta}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Tasks & Achievements */}
        <div className="lg:col-span-5 space-y-6">
          <section className="sagb-panel rounded-xl p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#FF1E2D]" />
              <span>مهامي الحالية</span>
            </h3>
            <div className="divide-y divide-white/[0.06]">
              {myTasks.length === 0 ? (
                <div className="py-6 text-center text-sm text-[#A1A1AA]">
                  لا توجد مهام مسندة إليك حالياً.
                </div>
              ) : (
                myTasks.map((t) => (
                  <div key={t.id} className="py-3">
                    <div className="text-sm font-semibold text-white">{t.title}</div>
                    <div className="text-xs text-[#A1A1AA] mt-1">
                      {t.status === 'done'
                        ? 'مكتملة'
                        : t.status === 'in_progress'
                        ? 'قيد التنفيذ'
                        : 'للتنفيذ'}{' '}
                      · موعد التسليم: <span className="font-mono tabular-nums">{t.dueDate}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="sagb-panel rounded-xl p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF1E2D]" />
              <span>الإنجازات والأوسمة</span>
            </h3>
            <ul className="space-y-2.5">
              {currentUser.achievements.map((ach) => (
                <li key={ach} className="flex items-center gap-2.5 text-sm text-zinc-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{ach}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
